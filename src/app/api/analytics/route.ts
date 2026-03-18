import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const type = searchParams.get("type") || "overview";
  const character = searchParams.get("character") || null;
  const word = searchParams.get("word") || null;

  const db = getDb();

  try {
    if (type === "overview") {
      // Total lines and words per character
      const characterStats = db
        .prepare(
          `SELECT character,
                  COUNT(*) as line_count,
                  SUM(LENGTH(line) - LENGTH(REPLACE(line, ' ', '')) + 1) as word_count
           FROM lines
           GROUP BY character
           ORDER BY line_count DESC
           LIMIT 20`
        )
        .all();

      const totalEpisodes = db
        .prepare("SELECT COUNT(*) as count FROM episodes")
        .get() as { count: number };
      const totalLines = db
        .prepare("SELECT COUNT(*) as count FROM lines")
        .get() as { count: number };

      return NextResponse.json({
        characterStats,
        totalEpisodes: totalEpisodes.count,
        totalLines: totalLines.count,
      });
    }

    if (type === "character-by-episode") {
      // Word count per character per episode
      const targetChar = character || "Ross";
      const stats = db
        .prepare(
          `SELECT e.season, e.episode, e.title, l.character,
                  COUNT(*) as line_count,
                  SUM(LENGTH(l.line) - LENGTH(REPLACE(l.line, ' ', '')) + 1) as word_count
           FROM lines l
           JOIN episodes e ON l.episode_id = e.id
           WHERE l.character = ?
           GROUP BY e.id
           ORDER BY e.season, e.episode`
        )
        .all(targetChar);

      return NextResponse.json({ character: targetChar, episodes: stats });
    }

    if (type === "word-frequency") {
      // How many times a word/phrase appears per character
      if (!word) {
        return NextResponse.json(
          { error: "word parameter required" },
          { status: 400 }
        );
      }

      const stats = db
        .prepare(
          `SELECT character,
                  COUNT(*) as times_said
           FROM lines
           WHERE LOWER(line) LIKE ?
           GROUP BY character
           ORDER BY times_said DESC
           LIMIT 20`
        )
        .all(`%${word.toLowerCase()}%`);

      // Also get episode breakdown
      const episodeBreakdown = db
        .prepare(
          `SELECT l.character, e.season, e.episode, e.title,
                  COUNT(*) as times_said
           FROM lines l
           JOIN episodes e ON l.episode_id = e.id
           WHERE LOWER(l.line) LIKE ?
           GROUP BY l.character, e.id
           ORDER BY times_said DESC
           LIMIT 50`
        )
        .all(`%${word.toLowerCase()}%`);

      return NextResponse.json({
        word,
        characterBreakdown: stats,
        episodeBreakdown,
      });
    }

    return NextResponse.json({ error: "Invalid type" }, { status: 400 });
  } catch (err) {
    console.error("Analytics error:", err);
    return NextResponse.json(
      { error: "Analytics failed" },
      { status: 500 }
    );
  }
}
