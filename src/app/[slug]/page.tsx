import { getDb } from "@/lib/db";
import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";

const CHARACTER_COLORS: Record<string, string> = {
  Ross: "text-blue-600",
  Rachel: "text-pink-600",
  Monica: "text-purple-600",
  Chandler: "text-orange-600",
  Joey: "text-red-600",
  Phoebe: "text-yellow-700",
};

interface EpisodeRow {
  id: number;
  season: number;
  episode: number;
  title: string;
  source_url: string;
  youtube_url: string | null;
}

interface LineRow {
  id: number;
  character: string;
  line: string;
  scene_context: string;
  line_number: number;
}

function parseSlug(slug: string): { season: number; episode: number } | null {
  // Match: s03e01-the-one-with... or s03e01
  const match = slug.match(/^s(\d{2})e(\d{2})/i);
  if (!match) return null;
  return { season: parseInt(match[1]), episode: parseInt(match[2]) };
}

function buildSlug(season: number, episode: number, title: string): string {
  const epCode = `s${String(season).padStart(2, "0")}e${String(episode).padStart(2, "0")}`;
  const titleSlug = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return `${epCode}-${titleSlug}`;
}

export async function generateStaticParams() {
  const db = getDb();
  const episodes = db
    .prepare("SELECT season, episode, title FROM episodes ORDER BY season, episode")
    .all() as { season: number; episode: number; title: string }[];

  return episodes.map((ep) => ({
    slug: buildSlug(ep.season, ep.episode, ep.title),
  }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const parsed = parseSlug(slug);
  if (!parsed) return { title: "Episode Not Found" };

  const db = getDb();
  const episode = db
    .prepare("SELECT * FROM episodes WHERE season = ? AND episode = ?")
    .get(parsed.season, parsed.episode) as EpisodeRow | undefined;

  if (!episode) return { title: "Episode Not Found" };

  const epCode = `S${String(episode.season).padStart(2, "0")}E${String(episode.episode).padStart(2, "0")}`;

  return {
    title: `${epCode} - ${episode.title} | Friends Transcript`,
    description: `Full transcript for Friends ${epCode}: ${episode.title}. Read every line of dialogue from this episode.`,
  };
}

export default async function EpisodePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const parsed = parseSlug(slug);
  if (!parsed) notFound();

  const db = getDb();
  const episode = db
    .prepare("SELECT * FROM episodes WHERE season = ? AND episode = ?")
    .get(parsed.season, parsed.episode) as EpisodeRow | undefined;

  if (!episode) notFound();

  const lines = db
    .prepare(
      "SELECT id, character, line, scene_context, line_number FROM lines WHERE episode_id = ? ORDER BY line_number"
    )
    .all(episode.id) as LineRow[];

  const epCode = `S${String(episode.season).padStart(2, "0")}E${String(episode.episode).padStart(2, "0")}`;
  const youtubeUrl =
    episode.youtube_url ||
    `https://www.youtube.com/results?search_query=${encodeURIComponent(`Friends ${epCode} ${episode.title}`)}`;

  // Get prev/next episodes for navigation
  const prevEp = db
    .prepare(
      "SELECT season, episode, title FROM episodes WHERE (season = ? AND episode = ? - 1) OR (season = ? - 1 AND episode = (SELECT MAX(episode) FROM episodes WHERE season = ? - 1)) ORDER BY season DESC, episode DESC LIMIT 1"
    )
    .get(episode.season, episode.episode, episode.season, episode.season) as
    | { season: number; episode: number; title: string }
    | undefined;
  const nextEp = db
    .prepare(
      "SELECT season, episode, title FROM episodes WHERE (season = ? AND episode = ? + 1) OR (season = ? + 1 AND episode = 1) ORDER BY season ASC, episode ASC LIMIT 1"
    )
    .get(episode.season, episode.episode, episode.season) as
    | { season: number; episode: number; title: string }
    | undefined;

  let currentScene = "";

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-100 py-6">
        <div className="max-w-4xl mx-auto px-4">
          <div className="flex items-center gap-4 text-sm mb-2">
            <Link
              href="/episodes"
              className="text-purple-500 hover:text-purple-700"
            >
              &larr; All Episodes
            </Link>
            <Link
              href={`/episodes?season=${episode.season}`}
              className="text-purple-500 hover:text-purple-700"
            >
              Season {episode.season}
            </Link>
          </div>
          <h1 className="text-2xl font-bold text-gray-800">
            <span className="text-gray-400 font-normal">{epCode}</span>{" "}
            {episode.title}
          </h1>
          <div className="flex items-center gap-3 mt-3">
            <a
              href={youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 bg-red-500 hover:bg-red-600 text-white px-4 py-1.5 rounded-lg text-sm font-medium transition-colors"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
              </svg>
              Watch on YouTube
            </a>
            <span className="text-sm text-gray-400">
              {lines.length} lines of dialogue
            </span>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-6">
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <div className="space-y-1.5">
            {lines.map((line) => {
              const sceneChanged =
                line.scene_context && line.scene_context !== currentScene;
              if (line.scene_context) currentScene = line.scene_context;
              const colorClass =
                CHARACTER_COLORS[line.character] || "text-gray-700";

              return (
                <div key={line.id}>
                  {sceneChanged && (
                    <p className="text-xs text-gray-400 italic mt-4 mb-2 border-t border-gray-100 pt-3">
                      [{line.scene_context}]
                    </p>
                  )}
                  <p className="text-sm leading-relaxed">
                    <span className={`font-semibold ${colorClass}`}>
                      {line.character}:
                    </span>{" "}
                    <span className="text-gray-700">{line.line}</span>
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Episode navigation */}
        <div className="flex justify-between items-center mt-6">
          {prevEp ? (
            <Link
              href={`/${buildSlug(prevEp.season, prevEp.episode, prevEp.title)}`}
              className="text-purple-500 hover:text-purple-700 text-sm"
            >
              &larr; S{String(prevEp.season).padStart(2, "0")}E
              {String(prevEp.episode).padStart(2, "0")}
            </Link>
          ) : (
            <div />
          )}
          {nextEp ? (
            <Link
              href={`/${buildSlug(nextEp.season, nextEp.episode, nextEp.title)}`}
              className="text-purple-500 hover:text-purple-700 text-sm"
            >
              S{String(nextEp.season).padStart(2, "0")}E
              {String(nextEp.episode).padStart(2, "0")} &rarr;
            </Link>
          ) : (
            <div />
          )}
        </div>
      </div>
    </main>
  );
}
