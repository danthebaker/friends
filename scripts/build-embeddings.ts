import Database from "better-sqlite3";
import path from "path";
import fs from "fs";

const DB_PATH = path.join(process.cwd(), "data", "friends.db");
const EMBEDDINGS_DIR = path.join(process.cwd(), "data", "embeddings");
const BATCH_SIZE = 64;
const MODEL_NAME = "Xenova/all-MiniLM-L6-v2"; // 384-dim, fast, good quality

interface LineRow {
  id: number;
  character: string;
  line: string;
  episode_id: number;
}

async function main() {
  // Dynamic import for ESM module
  const { pipeline } = await import("@xenova/transformers");

  console.log("Loading embedding model...");
  const embedder = await pipeline("feature-extraction", MODEL_NAME, {
    quantized: true,
  });
  console.log("Model loaded.");

  const db = new Database(DB_PATH);

  // Ensure embeddings directory exists
  fs.mkdirSync(EMBEDDINGS_DIR, { recursive: true });

  // Get all lines
  const lines = db
    .prepare(
      "SELECT id, character, line, episode_id FROM lines ORDER BY id"
    )
    .all() as LineRow[];

  console.log(`Processing ${lines.length} lines...`);

  const EMBEDDING_DIM = 384;
  const totalBytes = lines.length * EMBEDDING_DIM * 4; // float32
  console.log(
    `Embedding file will be ${(totalBytes / 1024 / 1024).toFixed(1)} MB`
  );

  // Store line IDs mapping (line_id → index in the embedding file)
  const idMapPath = path.join(EMBEDDINGS_DIR, "id_map.json");
  const embeddingsPath = path.join(EMBEDDINGS_DIR, "embeddings.bin");

  // Check for resume point
  let startIdx = 0;
  let idMap: number[] = [];
  let writeStream: fs.WriteStream;

  if (fs.existsSync(embeddingsPath) && fs.existsSync(idMapPath)) {
    const existingMap = JSON.parse(fs.readFileSync(idMapPath, "utf-8"));
    const existingSize = fs.statSync(embeddingsPath).size;
    const expectedSize = existingMap.length * EMBEDDING_DIM * 4;

    if (existingSize === expectedSize && existingMap.length < lines.length) {
      startIdx = existingMap.length;
      idMap = existingMap;
      console.log(`Resuming from line ${startIdx}/${lines.length}`);
      writeStream = fs.createWriteStream(embeddingsPath, { flags: "a" });
    } else if (existingMap.length >= lines.length) {
      console.log("Embeddings already complete!");
      db.close();
      return;
    } else {
      writeStream = fs.createWriteStream(embeddingsPath);
    }
  } else {
    writeStream = fs.createWriteStream(embeddingsPath);
  }

  const startTime = Date.now();
  let processed = startIdx;

  for (let i = startIdx; i < lines.length; i += BATCH_SIZE) {
    const batch = lines.slice(i, Math.min(i + BATCH_SIZE, lines.length));
    const texts = batch.map(
      (l) => `${l.character}: ${l.line}`
    );

    const output = await embedder(texts, {
      pooling: "mean",
      normalize: true,
    });

    // Write embeddings as float32
    for (let j = 0; j < batch.length; j++) {
      const embedding = new Float32Array(EMBEDDING_DIM);
      for (let k = 0; k < EMBEDDING_DIM; k++) {
        embedding[k] = output.data[j * EMBEDDING_DIM + k];
      }
      const buffer = Buffer.from(embedding.buffer);
      writeStream.write(buffer);
      idMap.push(batch[j].id);
    }

    processed += batch.length;

    if (processed % 1000 === 0 || processed === lines.length) {
      const elapsed = (Date.now() - startTime) / 1000;
      const rate = (processed - startIdx) / elapsed;
      const remaining = (lines.length - processed) / rate;
      console.log(
        `  ${processed}/${lines.length} (${((processed / lines.length) * 100).toFixed(1)}%) - ${rate.toFixed(0)} lines/sec - ~${remaining.toFixed(0)}s remaining`
      );
      // Save id map periodically for resume
      fs.writeFileSync(idMapPath, JSON.stringify(idMap));
    }
  }

  writeStream.end();

  // Final save
  fs.writeFileSync(idMapPath, JSON.stringify(idMap));

  // Also save metadata
  const metadata = {
    model: MODEL_NAME,
    dimension: EMBEDDING_DIM,
    totalLines: lines.length,
    dtype: "float32",
    createdAt: new Date().toISOString(),
  };
  fs.writeFileSync(
    path.join(EMBEDDINGS_DIR, "metadata.json"),
    JSON.stringify(metadata, null, 2)
  );

  console.log(`\nDone! Embeddings saved to ${EMBEDDINGS_DIR}`);
  console.log(`  ${lines.length} embeddings × ${EMBEDDING_DIM} dimensions`);
  console.log(
    `  File size: ${(fs.statSync(embeddingsPath).size / 1024 / 1024).toFixed(1)} MB`
  );

  db.close();
}

main().catch(console.error);
