"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const CHARACTER_COLORS: Record<string, string> = {
  Ross: "#3B82F6",
  Rachel: "#EC4899",
  Monica: "#8B5CF6",
  Chandler: "#F97316",
  Joey: "#EF4444",
  Phoebe: "#EAB308",
};

const MAIN_CHARACTERS = ["Ross", "Rachel", "Monica", "Chandler", "Joey", "Phoebe"];

interface CharacterStat {
  character: string;
  line_count: number;
  word_count: number;
}

interface EpisodeStat {
  season: number;
  episode: number;
  title: string;
  character: string;
  line_count: number;
  word_count: number;
}

interface WordFreqResult {
  word: string;
  characterBreakdown: { character: string; times_said: number }[];
  episodeBreakdown: {
    character: string;
    season: number;
    episode: number;
    title: string;
    times_said: number;
  }[];
}

export default function AnalyticsPage() {
  const [overview, setOverview] = useState<{
    characterStats: CharacterStat[];
    totalEpisodes: number;
    totalLines: number;
  } | null>(null);
  const [selectedChar, setSelectedChar] = useState("Ross");
  const [episodeStats, setEpisodeStats] = useState<EpisodeStat[] | null>(null);
  const [wordSearch, setWordSearch] = useState("");
  const [wordResults, setWordResults] = useState<WordFreqResult | null>(null);
  const [wordLoading, setWordLoading] = useState(false);

  useEffect(() => {
    fetch("/api/analytics?type=overview")
      .then((r) => r.json())
      .then(setOverview);
  }, []);

  useEffect(() => {
    fetch(`/api/analytics?type=character-by-episode&character=${selectedChar}`)
      .then((r) => r.json())
      .then((d) => setEpisodeStats(d.episodes));
  }, [selectedChar]);

  function searchWord() {
    if (!wordSearch.trim()) return;
    setWordLoading(true);
    fetch(
      `/api/analytics?type=word-frequency&word=${encodeURIComponent(wordSearch.trim())}`
    )
      .then((r) => r.json())
      .then(setWordResults)
      .finally(() => setWordLoading(false));
  }

  const mainCharStats = overview?.characterStats.filter((s) =>
    MAIN_CHARACTERS.includes(s.character)
  );
  const maxWords = mainCharStats
    ? Math.max(...mainCharStats.map((s) => s.word_count))
    : 1;

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-100 py-6">
        <div className="max-w-5xl mx-auto px-4 flex items-center justify-between">
          <div>
            <Link href="/" className="text-purple-500 hover:text-purple-700 text-sm">
              &larr; Back to Search
            </Link>
            <h1 className="text-3xl font-bold text-gray-800 mt-1">
              Friends Analytics
            </h1>
          </div>
          {overview && (
            <div className="text-right text-sm text-gray-500">
              <p>{overview.totalEpisodes} episodes</p>
              <p>{overview.totalLines.toLocaleString()} lines of dialogue</p>
            </div>
          )}
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">
        {/* Character Word Counts */}
        <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-xl font-semibold text-gray-800 mb-4">
            Total Words by Character
          </h2>
          {mainCharStats && (
            <div className="space-y-3">
              {mainCharStats.map((stat) => (
                <div key={stat.character} className="flex items-center gap-3">
                  <span className="w-24 text-sm font-medium text-gray-700">
                    {stat.character}
                  </span>
                  <div className="flex-1 bg-gray-100 rounded-full h-8 overflow-hidden">
                    <div
                      className="h-full rounded-full flex items-center pl-3 text-white text-xs font-medium transition-all duration-500"
                      style={{
                        width: `${(stat.word_count / maxWords) * 100}%`,
                        backgroundColor:
                          CHARACTER_COLORS[stat.character] || "#6B7280",
                      }}
                    >
                      {stat.word_count.toLocaleString()} words
                    </div>
                  </div>
                  <span className="text-xs text-gray-400 w-20 text-right">
                    {stat.line_count.toLocaleString()} lines
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Words per Episode */}
        <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-xl font-semibold text-gray-800 mb-4">
            Words per Episode
          </h2>
          <div className="flex gap-2 mb-4">
            {MAIN_CHARACTERS.map((char) => (
              <button
                key={char}
                onClick={() => setSelectedChar(char)}
                className={`px-3 py-1 rounded-full text-sm font-medium transition-all ${
                  char === selectedChar
                    ? "text-white shadow-md"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
                style={
                  char === selectedChar
                    ? { backgroundColor: CHARACTER_COLORS[char] }
                    : {}
                }
              >
                {char}
              </button>
            ))}
          </div>

          {episodeStats && (
            <div className="overflow-x-auto">
              <div className="flex items-end gap-[2px] h-48 min-w-[800px]">
                {episodeStats.map((ep, i) => {
                  const maxEpWords = Math.max(
                    ...episodeStats.map((e) => e.word_count)
                  );
                  const height = (ep.word_count / maxEpWords) * 100;
                  return (
                    <div
                      key={i}
                      className="flex-1 rounded-t group relative cursor-pointer"
                      style={{
                        height: `${height}%`,
                        backgroundColor:
                          CHARACTER_COLORS[selectedChar] || "#6B7280",
                        opacity: 0.7,
                        minWidth: "3px",
                      }}
                      title={`S${String(ep.season).padStart(2, "0")}E${String(ep.episode).padStart(2, "0")}: ${ep.title} (${ep.word_count} words)`}
                    >
                      <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:block bg-gray-800 text-white text-xs rounded px-2 py-1 whitespace-nowrap z-10">
                        S{String(ep.season).padStart(2, "0")}E
                        {String(ep.episode).padStart(2, "0")}: {ep.word_count}{" "}
                        words
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex justify-between text-xs text-gray-400 mt-2 min-w-[800px]">
                <span>Season 1</span>
                <span>Season 5</span>
                <span>Season 10</span>
              </div>
            </div>
          )}
        </section>

        {/* Word/Phrase Frequency */}
        <section className="bg-white rounded-xl shadow-sm border border-gray-100 p-6">
          <h2 className="text-xl font-semibold text-gray-800 mb-4">
            Word/Phrase Frequency
          </h2>
          <div className="flex gap-2 mb-4">
            <input
              type="text"
              value={wordSearch}
              onChange={(e) => setWordSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && searchWord()}
              placeholder='Search for a word or phrase (e.g., "oh my god")'
              className="flex-1 px-4 py-2 border border-gray-200 rounded-lg focus:border-purple-500 focus:outline-none text-gray-900"
            />
            <button
              onClick={searchWord}
              disabled={wordLoading}
              className="bg-purple-600 hover:bg-purple-700 text-white px-6 py-2 rounded-lg transition-colors disabled:opacity-50"
            >
              {wordLoading ? "..." : "Search"}
            </button>
          </div>

          <div className="flex flex-wrap gap-2 mb-4">
            {["oh my god", "I know", "how you doin", "dude", "honey", "totally", "literally"].map((w) => (
              <button
                key={w}
                onClick={() => {
                  setWordSearch(w);
                  setTimeout(() => {
                    fetch(`/api/analytics?type=word-frequency&word=${encodeURIComponent(w)}`)
                      .then((r) => r.json())
                      .then(setWordResults);
                  }, 0);
                }}
                className="text-xs px-2 py-1 bg-gray-100 rounded-full text-gray-500 hover:text-purple-600 hover:bg-purple-50"
              >
                {w}
              </button>
            ))}
          </div>

          {wordResults && (
            <div className="space-y-4">
              <h3 className="text-lg font-medium text-gray-700">
                &ldquo;{wordResults.word}&rdquo; — times said by character:
              </h3>
              <div className="space-y-2">
                {wordResults.characterBreakdown.slice(0, 10).map((item) => {
                  const max = wordResults.characterBreakdown[0]?.times_said || 1;
                  return (
                    <div key={item.character} className="flex items-center gap-3">
                      <span className="w-24 text-sm font-medium text-gray-700">
                        {item.character}
                      </span>
                      <div className="flex-1 bg-gray-100 rounded-full h-6 overflow-hidden">
                        <div
                          className="h-full rounded-full flex items-center pl-3 text-white text-xs font-medium"
                          style={{
                            width: `${(item.times_said / max) * 100}%`,
                            backgroundColor:
                              CHARACTER_COLORS[item.character] || "#6B7280",
                            minWidth: "40px",
                          }}
                        >
                          {item.times_said}x
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
