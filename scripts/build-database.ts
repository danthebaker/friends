import Database from "better-sqlite3";
import { readFileSync } from "fs";
import { join } from "path";

const DATA_DIR = join(__dirname, "..", "data");
const DB_PATH = join(DATA_DIR, "friends.db");

interface ParsedLine {
  character: string;
  line: string;
  sceneContext: string;
  lineNumber: number;
}

interface ParsedEpisode {
  season: number;
  episode: number;
  title: string;
  sourceUrl: string;
  lines: ParsedLine[];
}

function main() {
  const episodes: ParsedEpisode[] = JSON.parse(
    readFileSync(join(DATA_DIR, "episodes.json"), "utf-8")
  );

  console.log(`Building database with ${episodes.length} episodes...`);

  // Create fresh database
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");

  // Create tables
  db.exec(`
    DROP TABLE IF EXISTS lines_fts;
    DROP TABLE IF EXISTS lines;
    DROP TABLE IF EXISTS episodes;
    DROP TABLE IF EXISTS youtube_cache;

    CREATE TABLE episodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      season INTEGER NOT NULL,
      episode INTEGER NOT NULL,
      title TEXT NOT NULL,
      source_url TEXT,
      youtube_url TEXT,
      UNIQUE(season, episode)
    );

    CREATE TABLE lines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      episode_id INTEGER NOT NULL REFERENCES episodes(id),
      character TEXT NOT NULL,
      line TEXT NOT NULL,
      scene_context TEXT DEFAULT '',
      line_number INTEGER NOT NULL
    );

    CREATE INDEX idx_lines_character ON lines(character);
    CREATE INDEX idx_lines_episode ON lines(episode_id);

    CREATE VIRTUAL TABLE lines_fts USING fts5(
      line,
      character,
      content='lines',
      content_rowid='id',
      tokenize='porter unicode61'
    );

    CREATE TABLE youtube_videos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      episode_id INTEGER NOT NULL REFERENCES episodes(id),
      video_id TEXT NOT NULL,
      video_title TEXT,
      channel_name TEXT,
      UNIQUE(episode_id, video_id)
    );

    CREATE TABLE youtube_captions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      youtube_video_id INTEGER NOT NULL REFERENCES youtube_videos(id),
      text TEXT NOT NULL,
      start_seconds REAL NOT NULL,
      duration_seconds REAL NOT NULL
    );

    CREATE INDEX idx_captions_video ON youtube_captions(youtube_video_id);

    CREATE TABLE line_timestamps (
      line_id INTEGER PRIMARY KEY REFERENCES lines(id),
      youtube_video_id INTEGER NOT NULL REFERENCES youtube_videos(id),
      start_seconds REAL NOT NULL,
      confidence REAL DEFAULT 0
    );

    CREATE INDEX idx_timestamps_video ON line_timestamps(youtube_video_id);
  `);

  const insertEpisode = db.prepare(`
    INSERT INTO episodes (season, episode, title, source_url)
    VALUES (?, ?, ?, ?)
  `);

  const insertLine = db.prepare(`
    INSERT INTO lines (episode_id, character, line, scene_context, line_number)
    VALUES (?, ?, ?, ?, ?)
  `);

  const insertFts = db.prepare(`
    INSERT INTO lines_fts (rowid, line, character)
    VALUES (?, ?, ?)
  `);

  let totalLines = 0;

  const insertAll = db.transaction(() => {
    for (const ep of episodes) {
      const result = insertEpisode.run(
        ep.season,
        ep.episode,
        ep.title,
        ep.sourceUrl
      );
      const episodeId = result.lastInsertRowid;

      for (const line of ep.lines) {
        const lineResult = insertLine.run(
          episodeId,
          line.character,
          line.line,
          line.sceneContext,
          line.lineNumber
        );
        const lineId = lineResult.lastInsertRowid;

        insertFts.run(lineId, line.line, line.character);
        totalLines++;
      }
    }
  });

  insertAll();

  // Add Part 2 entries for combined two-part episodes.
  // These episodes were combined into single transcript pages on the source site.
  // We link Part 2 to the same lines as Part 1 so searches show the correct episode.
  const COMBINED_EPISODES: {
    part1: [number, number];
    part2: [number, number];
    part2Title: string;
  }[] = [
    {
      part1: [2, 12],
      part2: [2, 13],
      part2Title: "The One After the Superbowl, Part 2",
    },
    {
      part1: [4, 23],
      part2: [4, 24],
      part2Title: "The One With Ross's Wedding, Part 2",
    },
    {
      part1: [5, 23],
      part2: [5, 24],
      part2Title: "The One In Vegas, Part 2",
    },
    {
      part1: [6, 15],
      part2: [6, 16],
      part2Title: "The One That Could Have Been, Part 2",
    },
    {
      part1: [6, 24],
      part2: [6, 25],
      part2Title: "The One With The Proposal, Part 2",
    },
    {
      part1: [7, 23],
      part2: [7, 24],
      part2Title: "The One With Monica and Chandler's Wedding, Part 2",
    },
    {
      part1: [8, 23],
      part2: [8, 24],
      part2Title: "The One Where Rachel Has A Baby, Part 2",
    },
    {
      part1: [9, 23],
      part2: [9, 24],
      part2Title: "The One In Barbados, Part 2",
    },
    {
      part1: [10, 17],
      part2: [10, 18],
      part2Title: "The Last One, Part 2",
    },
  ];

  // Also update Part 1 titles to include "Part 1" where missing
  const PART1_TITLE_UPDATES: Record<string, string> = {
    "2-12": "The One After the Superbowl, Part 1",
    "4-23": "The One With Ross's Wedding, Part 1",
    "5-23": "The One In Vegas, Part 1",
    "6-15": "The One That Could Have Been, Part 1",
    "6-24": "The One With The Proposal, Part 1",
    "7-23": "The One With Monica and Chandler's Wedding, Part 1",
    "8-23": "The One Where Rachel Has A Baby, Part 1",
    "9-23": "The One In Barbados, Part 1",
    "10-17": "The Last One, Part 1",
  };

  for (const [key, title] of Object.entries(PART1_TITLE_UPDATES)) {
    const [s, e] = key.split("-").map(Number);
    db.prepare(
      "UPDATE episodes SET title = ? WHERE season = ? AND episode = ?"
    ).run(title, s, e);
  }

  for (const combo of COMBINED_EPISODES) {
    const [s1, e1] = combo.part1;
    const [s2, e2] = combo.part2;

    // Get the part 1 episode to find its source_url
    const part1 = db
      .prepare("SELECT id, source_url FROM episodes WHERE season = ? AND episode = ?")
      .get(s1, e1) as { id: number; source_url: string } | undefined;

    if (!part1) continue;

    // Insert Part 2 episode entry
    const result = db
      .prepare(
        "INSERT INTO episodes (season, episode, title, source_url) VALUES (?, ?, ?, ?)"
      )
      .run(s2, e2, combo.part2Title, part1.source_url);
    const part2Id = result.lastInsertRowid;

    // Find the approximate midpoint of lines in Part 1 to split between the two parts
    const lineCount = db
      .prepare("SELECT COUNT(*) as count FROM lines WHERE episode_id = ?")
      .get(part1.id) as { count: number };
    const midpoint = Math.floor(lineCount.count / 2);

    // Move the second half of lines to Part 2
    const linesToMove = db
      .prepare(
        "SELECT id FROM lines WHERE episode_id = ? ORDER BY line_number LIMIT -1 OFFSET ?"
      )
      .all(part1.id, midpoint) as { id: number }[];

    const moveStmt = db.prepare(
      "UPDATE lines SET episode_id = ? WHERE id = ?"
    );
    for (const line of linesToMove) {
      moveStmt.run(part2Id, line.id);
    }

    console.log(
      `Split S${String(s1).padStart(2, "0")}E${String(e1).padStart(2, "0")} → Part 1 (${midpoint} lines) + Part 2 (${linesToMove.length} lines)`
    );
  }

  console.log(`Database built at ${DB_PATH}`);
  console.log(`Episodes: ${episodes.length}`);
  console.log(`Dialogue lines: ${totalLines}`);

  // Quick verification
  const episodeCount = db
    .prepare("SELECT COUNT(*) as count FROM episodes")
    .get() as { count: number };
  const lineCount = db
    .prepare("SELECT COUNT(*) as count FROM lines")
    .get() as { count: number };
  const topChars = db
    .prepare(
      "SELECT character, COUNT(*) as count FROM lines GROUP BY character ORDER BY count DESC LIMIT 10"
    )
    .all() as { character: string; count: number }[];

  console.log(`\nVerification:`);
  console.log(`  Episodes in DB: ${episodeCount.count}`);
  console.log(`  Lines in DB: ${lineCount.count}`);
  console.log(`  Top characters:`);
  for (const row of topChars) {
    console.log(`    ${row.character}: ${row.count}`);
  }

  // Test FTS search
  const testResults = db
    .prepare(
      `SELECT l.character, l.line, e.season, e.episode, e.title
     FROM lines_fts
     JOIN lines l ON lines_fts.rowid = l.id
     JOIN episodes e ON l.episode_id = e.id
     WHERE lines_fts MATCH '"we were on a break"'
     LIMIT 5`
    )
    .all() as {
    character: string;
    line: string;
    season: number;
    episode: number;
    title: string;
  }[];

  console.log(`\nTest search: "we were on a break"`);
  for (const r of testResults) {
    console.log(
      `  ${r.character}: "${r.line}" (S${String(r.season).padStart(2, "0")}E${String(r.episode).padStart(2, "0")} - ${r.title})`
    );
  }

  db.close();
}

main();
