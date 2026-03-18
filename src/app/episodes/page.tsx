"use client";

import { useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";

interface SeasonOverview {
  season: number;
  episode_count: number;
  total_lines: number;
}

interface EpisodeSummary {
  id: number;
  season: number;
  episode: number;
  title: string;
  line_count: number;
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

function EpisodesContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const seasonParam = searchParams.get("season");

  const [seasons, setSeasons] = useState<SeasonOverview[] | null>(null);
  const [episodes, setEpisodes] = useState<EpisodeSummary[] | null>(null);
  const [selectedSeason, setSelectedSeason] = useState<number | null>(
    seasonParam ? Number(seasonParam) : null
  );

  useEffect(() => {
    fetch("/api/episodes")
      .then((r) => r.json())
      .then((d) => setSeasons(d.seasons));
  }, []);

  useEffect(() => {
    if (selectedSeason) {
      fetch(`/api/episodes?season=${selectedSeason}`)
        .then((r) => r.json())
        .then((d) => setEpisodes(d.episodes));
    }
  }, [selectedSeason]);

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-100 py-6">
        <div className="max-w-5xl mx-auto px-4">
          <Link
            href="/"
            className="text-purple-500 hover:text-purple-700 text-sm"
          >
            &larr; Back to Search
          </Link>
          <h1 className="text-3xl font-bold text-gray-800 mt-1">
            Browse Episodes
          </h1>
          <p className="text-gray-500 text-sm mt-1">
            All 236 episodes across 10 seasons
          </p>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Season selector */}
        <div className="flex flex-wrap gap-2 mb-8">
          {seasons?.map((s) => (
            <button
              key={s.season}
              onClick={() => {
                setSelectedSeason(s.season);
                router.push(`/episodes?season=${s.season}`);
              }}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                selectedSeason === s.season
                  ? "bg-purple-600 text-white shadow-md"
                  : "bg-white text-gray-600 border border-gray-200 hover:border-purple-300"
              }`}
            >
              Season {s.season}
              <span className="ml-1.5 opacity-70">
                ({s.episode_count} eps)
              </span>
            </button>
          ))}
        </div>

        {/* Episodes list */}
        {selectedSeason && episodes && (
          <div className="grid gap-3">
            {episodes.map((ep) => {
              const epCode = `S${String(ep.season).padStart(2, "0")}E${String(ep.episode).padStart(2, "0")}`;
              const slug = buildSlug(ep.season, ep.episode, ep.title);
              return (
                <Link
                  key={ep.id}
                  href={`/${slug}`}
                  className="bg-white rounded-lg border border-gray-100 p-4 hover:shadow-md hover:border-purple-200 transition-all flex items-center justify-between"
                >
                  <div>
                    <span className="text-sm text-gray-400 font-mono">
                      {epCode}
                    </span>
                    <span className="ml-3 text-gray-800 font-medium">
                      {ep.title}
                    </span>
                  </div>
                  <span className="text-xs text-gray-400">
                    {ep.line_count} lines
                  </span>
                </Link>
              );
            })}
          </div>
        )}

        {!selectedSeason && (
          <div className="text-center py-12 text-gray-400">
            Select a season above to browse episodes
          </div>
        )}
      </div>
    </main>
  );
}

export default function EpisodesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-4 border-purple-500 border-t-transparent" />
        </div>
      }
    >
      <EpisodesContent />
    </Suspense>
  );
}
