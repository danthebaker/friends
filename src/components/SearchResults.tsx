"use client";

import { useState } from "react";
import type { SearchResult } from "@/lib/types";
import { buildYouTubeSearchUrl } from "@/lib/youtube";

const CHARACTER_COLORS: Record<string, string> = {
  Ross: "text-blue-600 bg-blue-50",
  Rachel: "text-pink-600 bg-pink-50",
  Monica: "text-purple-600 bg-purple-50",
  Chandler: "text-orange-600 bg-orange-50",
  Joey: "text-red-600 bg-red-50",
  Phoebe: "text-yellow-700 bg-yellow-50",
};

function highlightMatch(text: string, query: string): string {
  if (!query) return text;
  const words = query
    .replace(/[^\w\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 2);
  if (words.length === 0) return text;
  const regex = new RegExp(`(${words.join("|")})`, "gi");
  return text.replace(
    regex,
    '<mark class="bg-yellow-200 rounded px-0.5">$1</mark>'
  );
}

function formatTimestamp(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function YouTubeEmbed({
  videoId,
  startSeconds,
}: {
  videoId: string;
  startSeconds: number;
}) {
  const start = Math.floor(startSeconds);
  return (
    <div className="mt-3 rounded-lg overflow-hidden border border-gray-200 bg-black">
      <div className="relative w-full" style={{ paddingBottom: "56.25%" }}>
        <iframe
          className="absolute inset-0 w-full h-full"
          src={`https://www.youtube.com/embed/${videoId}?start=${start}&rel=0`}
          title="YouTube video player"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
        />
      </div>
    </div>
  );
}

function ResultCard({
  result,
  query,
}: {
  result: SearchResult;
  query: string;
}) {
  const [showContext, setShowContext] = useState(false);
  const [showVideo, setShowVideo] = useState(false);

  const colorClass =
    CHARACTER_COLORS[result.character] || "text-gray-600 bg-gray-50";
  const episodeCode = `S${String(result.season).padStart(2, "0")}E${String(result.episode).padStart(2, "0")}`;

  const hasExactTimestamp = result.youtubeVideoId && result.youtubeTimestamp != null;
  const fallbackUrl = buildYouTubeSearchUrl(
    result.season,
    result.episode,
    result.title,
    result.character,
    result.line
  );

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-5 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <span
              className={`px-3 py-0.5 rounded-full text-sm font-semibold ${colorClass}`}
            >
              {result.character}
            </span>
            <span className="text-xs text-gray-400 bg-gray-50 px-2 py-0.5 rounded">
              {episodeCode}
            </span>
            {hasExactTimestamp && (
              <span className="text-xs text-green-600 bg-green-50 px-2 py-0.5 rounded font-medium">
                @ {formatTimestamp(result.youtubeTimestamp!)}
              </span>
            )}
          </div>

          <p
            className="text-gray-800 text-lg leading-relaxed"
            dangerouslySetInnerHTML={{
              __html: highlightMatch(result.line, query),
            }}
          />

          <p className="text-sm text-gray-500 mt-2">
            {result.title}
            {result.sceneContext && (
              <span className="text-gray-400">
                {" "}
                &middot; {result.sceneContext}
              </span>
            )}
          </p>
        </div>

        <div className="flex flex-col gap-2 flex-shrink-0">
          {hasExactTimestamp ? (
            <button
              onClick={() => setShowVideo(!showVideo)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5 ${
                showVideo
                  ? "bg-gray-200 text-gray-700"
                  : "bg-red-500 hover:bg-red-600 text-white"
              }`}
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
              </svg>
              {showVideo ? "Hide" : "Watch"}
            </button>
          ) : (
            <a
              href={fallbackUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-gray-100 hover:bg-gray-200 text-gray-600 px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-1.5"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
              </svg>
              Search
            </a>
          )}
        </div>
      </div>

      {/* Embedded YouTube player at exact timestamp */}
      {showVideo && hasExactTimestamp && (
        <YouTubeEmbed
          videoId={result.youtubeVideoId!}
          startSeconds={result.youtubeTimestamp!}
        />
      )}

      {/* Context lines */}
      {result.context.length > 0 && (
        <div className="mt-3">
          <button
            onClick={() => setShowContext(!showContext)}
            className="text-xs text-purple-500 hover:text-purple-700 font-medium"
          >
            {showContext ? "Hide context" : "Show surrounding lines"}
          </button>

          {showContext && (
            <div className="mt-2 pl-4 border-l-2 border-gray-100 space-y-1">
              {result.context.map((ctx, i) => (
                <p key={i} className="text-sm text-gray-500">
                  <span className="font-medium text-gray-600">
                    {ctx.character}:
                  </span>{" "}
                  {ctx.line}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function SearchResults({
  results,
  query,
  aiPowered,
}: {
  results: SearchResult[];
  query: string;
  aiPowered: boolean;
}) {
  if (results.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500 text-lg">
          No results found for &ldquo;{query}&rdquo;
        </p>
        <p className="text-gray-400 text-sm mt-2">
          Try different search terms or remove the character filter
        </p>
      </div>
    );
  }

  const withTimestamp = results.filter(
    (r) => r.youtubeVideoId && r.youtubeTimestamp != null
  ).length;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <p className="text-sm text-gray-500">
          {results.length} result{results.length !== 1 ? "s" : ""}
          {withTimestamp > 0 && (
            <span className="ml-2 text-green-600">
              ({withTimestamp} with video)
            </span>
          )}
          {aiPowered && (
            <span className="ml-2 inline-flex items-center gap-1 text-purple-500">
              <svg
                className="w-3.5 h-3.5"
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path d="M10 1l2.39 4.84L17.3 6.9l-3.65 3.56.86 5.03L10 13.1l-4.51 2.39.86-5.03L2.7 6.9l4.91-1.06L10 1z" />
              </svg>
              AI-powered
            </span>
          )}
        </p>
      </div>

      <div className="space-y-4">
        {results.map((result) => (
          <ResultCard key={result.lineId} result={result} query={query} />
        ))}
      </div>
    </div>
  );
}
