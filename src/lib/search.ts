import { getDb } from "./db";
import type { SearchResult, ContextLine } from "./types";
import Anthropic from "@anthropic-ai/sdk";

interface FtsCandidate {
  line_id: number;
  character: string;
  line: string;
  scene_context: string;
  line_number: number;
  episode_id: number;
  season: number;
  episode: number;
  title: string;
  youtube_url: string | null;
  youtube_video_id: string | null;
  youtube_timestamp: number | null;
  youtube_confidence: number | null;
  rank: number;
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

function escapeFtsQuery(query: string): string {
  // If query is already quoted, use as-is
  if (query.startsWith('"') && query.endsWith('"')) {
    return query;
  }
  // Escape special FTS5 characters and create a simple query
  const words = query
    .replace(/[^\w\s'-]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0) return '""';
  if (words.length === 1) return `"${words[0]}"`;
  // Use phrase search for multi-word queries, or fallback to AND
  return words.map((w) => `"${w}"`).join(" ");
}

export function ftsSearch(
  query: string,
  character?: string | null,
  limit = 50
): SearchResult[] {
  const db = getDb();
  const ftsQuery = escapeFtsQuery(query);

  const sql = `
    SELECT l.id as line_id, l.character, l.line, l.scene_context, l.line_number,
           l.episode_id, e.season, e.episode, e.title, e.youtube_url,
           yv.video_id as youtube_video_id,
           lt.start_seconds as youtube_timestamp,
           lt.confidence as youtube_confidence,
           rank
    FROM lines_fts
    JOIN lines l ON lines_fts.rowid = l.id
    JOIN episodes e ON l.episode_id = e.id
    LEFT JOIN line_timestamps lt ON lt.line_id = l.id
      AND lt.id = (
        SELECT lt2.id FROM line_timestamps lt2
        WHERE lt2.line_id = l.id
        ORDER BY lt2.confidence DESC
        LIMIT 1
      )
    LEFT JOIN youtube_videos yv ON yv.id = lt.youtube_video_id
    WHERE lines_fts MATCH ?
    ${character ? "AND l.character = ?" : ""}
    ORDER BY rank
    LIMIT ?
  `;

  const params: (string | number)[] = [ftsQuery];
  if (character) params.push(character);
  params.push(limit);

  const rows = db.prepare(sql).all(...params) as FtsCandidate[];

  return rows.map((r) => ({
    lineId: r.line_id,
    character: r.character,
    line: r.line,
    sceneContext: r.scene_context,
    lineNumber: r.line_number,
    season: r.season,
    episode: r.episode,
    title: r.title,
    youtubeUrl: r.youtube_url,
    youtubeVideoId: r.youtube_video_id || null,
    youtubeTimestamp: r.youtube_timestamp ?? null,
    youtubeConfidence: r.youtube_confidence ?? null,
    context: getContext(r.episode_id, r.line_number),
  }));
}

export async function aiSearch(
  query: string,
  character: string | null,
  apiKey: string
): Promise<SearchResult[]> {
  const client = new Anthropic({ apiKey });

  // Step 1: Ask Claude to interpret the query into search terms
  const interpretResponse = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 300,
    messages: [
      {
        role: "user",
        content: `You are helping search a database of Friends TV show transcripts. The user is searching for: "${query}"${character ? ` (specifically lines by ${character})` : ""}

Extract search terms that would match dialogue lines in the transcript. Return a JSON object with:
- "ftsTerms": array of key words/phrases to search for (2-5 terms, most specific first)
- "character": the character name if one is implied (or null)

Only return the JSON, no other text.`,
      },
    ],
  });

  let searchTerms: string[] = [query];
  let aiCharacter = character;

  try {
    const content = interpretResponse.content[0];
    if (content.type === "text") {
      const parsed = JSON.parse(content.text);
      if (parsed.ftsTerms && Array.isArray(parsed.ftsTerms)) {
        searchTerms = parsed.ftsTerms;
      }
      if (parsed.character && !character) {
        aiCharacter = parsed.character;
      }
    }
  } catch {
    // Fall back to original query
  }

  // Step 2: Run multiple FTS searches with the extracted terms
  const allCandidates: SearchResult[] = [];
  const seenIds = new Set<number>();

  for (const term of searchTerms) {
    const results = ftsSearch(term, aiCharacter, 30);
    for (const r of results) {
      if (!seenIds.has(r.lineId)) {
        seenIds.add(r.lineId);
        allCandidates.push(r);
      }
    }
  }

  if (allCandidates.length === 0) {
    return [];
  }

  // Step 3: Ask Claude to rank the candidates
  const candidateSummary = allCandidates.slice(0, 80).map((r, i) => ({
    idx: i,
    char: r.character,
    line: r.line.slice(0, 200),
    ep: `S${String(r.season).padStart(2, "0")}E${String(r.episode).padStart(2, "0")}`,
  }));

  const rankResponse = await client.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 500,
    messages: [
      {
        role: "user",
        content: `The user searched for: "${query}"${character ? ` (by ${character})` : ""}

Here are candidate transcript lines from Friends:
${JSON.stringify(candidateSummary)}

Return a JSON array of the indices (idx values) of the most relevant results, ordered by relevance. Return at most 20 indices. Only return the JSON array, no other text.`,
      },
    ],
  });

  try {
    const content = rankResponse.content[0];
    if (content.type === "text") {
      const indices: number[] = JSON.parse(content.text);
      return indices
        .filter((i) => i >= 0 && i < allCandidates.length)
        .map((i) => allCandidates[i]);
    }
  } catch {
    // Fall back to FTS ranking
  }

  return allCandidates.slice(0, 20);
}
