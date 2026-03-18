import { getDb } from "./db";
import type { SearchResult, ContextLine } from "./types";
import path from "path";
import fs from "fs";

const EMBEDDINGS_DIR = path.join(process.cwd(), "data", "embeddings");
const EMBEDDING_DIM = 384;

// Cache loaded embeddings in memory
let embeddingsData: Float32Array | null = null;
let idMap: number[] | null = null;
let embedderInstance: any = null;

function loadEmbeddings(): { embeddings: Float32Array; ids: number[] } {
  if (embeddingsData && idMap) {
    return { embeddings: embeddingsData, ids: idMap };
  }

  const embeddingsPath = path.join(EMBEDDINGS_DIR, "embeddings.bin");
  const idMapPath = path.join(EMBEDDINGS_DIR, "id_map.json");

  if (!fs.existsSync(embeddingsPath) || !fs.existsSync(idMapPath)) {
    throw new Error(
      "Embeddings not found. Run: npx tsx scripts/build-embeddings.ts"
    );
  }

  const buffer = fs.readFileSync(embeddingsPath);
  embeddingsData = new Float32Array(
    buffer.buffer,
    buffer.byteOffset,
    buffer.byteLength / 4
  );
  idMap = JSON.parse(fs.readFileSync(idMapPath, "utf-8"));

  return { embeddings: embeddingsData, ids: idMap! };
}

async function getEmbedder() {
  if (embedderInstance) return embedderInstance;
  const { pipeline } = await import("@xenova/transformers");
  embedderInstance = await pipeline(
    "feature-extraction",
    "Xenova/all-MiniLM-L6-v2",
    { quantized: true }
  );
  return embedderInstance;
}

async function embedQuery(text: string): Promise<Float32Array> {
  const embedder = await getEmbedder();
  const output = await embedder([text], {
    pooling: "mean",
    normalize: true,
  });
  const embedding = new Float32Array(EMBEDDING_DIM);
  for (let i = 0; i < EMBEDDING_DIM; i++) {
    embedding[i] = output.data[i];
  }
  return embedding;
}

function cosineSimilarity(a: Float32Array, b: Float32Array, bOffset: number): number {
  // Vectors are already normalized, so dot product = cosine similarity
  let dot = 0;
  for (let i = 0; i < EMBEDDING_DIM; i++) {
    dot += a[i] * b[bOffset + i];
  }
  return dot;
}

function getContext(episodeId: number, lineNumber: number): ContextLine[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT character, line, line_number
       FROM lines
       WHERE episode_id = ? AND line_number BETWEEN ? AND ? AND line_number != ?
       ORDER BY line_number`
    )
    .all(episodeId, lineNumber - 2, lineNumber + 2, lineNumber) as {
    character: string;
    line: string;
    line_number: number;
  }[];

  return rows.map((r) => ({
    character: r.character,
    line: r.line,
    lineNumber: r.line_number,
  }));
}

export async function vectorSearch(
  query: string,
  character?: string | null,
  limit = 30
): Promise<SearchResult[]> {
  const { embeddings, ids } = loadEmbeddings();
  const queryEmbedding = await embedQuery(query);

  // Compute similarity for all lines
  const scores: { idx: number; score: number }[] = [];
  for (let i = 0; i < ids.length; i++) {
    const score = cosineSimilarity(queryEmbedding, embeddings, i * EMBEDDING_DIM);
    scores.push({ idx: i, score });
  }

  // Sort by score descending
  scores.sort((a, b) => b.score - a.score);

  // Fetch top candidates from DB
  const db = getDb();
  const results: SearchResult[] = [];

  for (const { idx, score } of scores) {
    if (results.length >= limit) break;
    if (score < 0.2) break; // minimum similarity threshold

    const lineId = ids[idx];
    const row = db
      .prepare(
        `SELECT l.id as line_id, l.character, l.line, l.scene_context, l.line_number,
                l.episode_id, e.season, e.episode, e.title, e.youtube_url,
                yv.video_id as youtube_video_id,
                lt.start_seconds as youtube_timestamp,
                lt.confidence as youtube_confidence
         FROM lines l
         JOIN episodes e ON l.episode_id = e.id
         LEFT JOIN line_timestamps lt ON lt.line_id = l.id
           AND lt.id = (
             SELECT lt2.id FROM line_timestamps lt2
             WHERE lt2.line_id = l.id
             ORDER BY lt2.confidence DESC
             LIMIT 1
           )
         LEFT JOIN youtube_videos yv ON yv.id = lt.youtube_video_id
         WHERE l.id = ?`
      )
      .get(lineId) as any;

    if (!row) continue;
    if (character && row.character !== character) continue;

    results.push({
      lineId: row.line_id,
      character: row.character,
      line: row.line,
      sceneContext: row.scene_context,
      lineNumber: row.line_number,
      season: row.season,
      episode: row.episode,
      title: row.title,
      youtubeUrl: row.youtube_url,
      youtubeVideoId: row.youtube_video_id || null,
      youtubeTimestamp: row.youtube_timestamp ?? null,
      youtubeConfidence: row.youtube_confidence ?? null,
      context: getContext(row.episode_id, row.line_number),
    });
  }

  return results;
}

export function isEmbeddingsAvailable(): boolean {
  try {
    const embeddingsPath = path.join(EMBEDDINGS_DIR, "embeddings.bin");
    const idMapPath = path.join(EMBEDDINGS_DIR, "id_map.json");
    return fs.existsSync(embeddingsPath) && fs.existsSync(idMapPath);
  } catch {
    return false;
  }
}
