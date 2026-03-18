import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const season = searchParams.get("season");
  const episodeId = searchParams.get("id");

  const db = getDb();

  try {
    if (episodeId) {
      // Get single episode with all its lines
      const episode = db
        .prepare("SELECT * FROM episodes WHERE id = ?")
        .get(Number(episodeId)) as {
        id: number;
        season: number;
        episode: number;
        title: string;
        source_url: string;
        youtube_url: string | null;
      } | undefined;

      if (!episode) {
        return NextResponse.json({ error: "Episode not found" }, { status: 404 });
      }

      const lines = db
        .prepare(
          "SELECT id, character, line, scene_context, line_number FROM lines WHERE episode_id = ? ORDER BY line_number"
        )
        .all(episode.id);

      return NextResponse.json({ episode, lines });
    }

    if (season) {
      // Get all episodes in a season
      const episodes = db
        .prepare(
          `SELECT e.id, e.season, e.episode, e.title,
                  COUNT(l.id) as line_count
           FROM episodes e
           LEFT JOIN lines l ON l.episode_id = e.id
           WHERE e.season = ?
           GROUP BY e.id
           ORDER BY e.episode`
        )
        .all(Number(season));

      return NextResponse.json({ season: Number(season), episodes });
    }

    // Get all seasons overview
    const seasons = db
      .prepare(
        `SELECT e.season,
                COUNT(DISTINCT e.id) as episode_count,
                SUM(line_counts.lc) as total_lines
         FROM episodes e
         LEFT JOIN (SELECT episode_id, COUNT(*) as lc FROM lines GROUP BY episode_id) line_counts
           ON line_counts.episode_id = e.id
         GROUP BY e.season
         ORDER BY e.season`
      )
      .all();

    return NextResponse.json({ seasons });
  } catch (err) {
    console.error("Episodes error:", err);
    return NextResponse.json({ error: "Failed to load episodes" }, { status: 500 });
  }
}
