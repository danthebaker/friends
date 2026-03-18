"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState, Suspense } from "react";
import SearchBar from "@/components/SearchBar";
import SearchResults from "@/components/SearchResults";
import type { SearchResponse } from "@/lib/types";

type SearchMode = "auto" | "semantic" | "fts";

function SearchContent() {
  const searchParams = useSearchParams();
  const query = searchParams.get("q") || "";
  const character = searchParams.get("character") || "";
  const [data, setData] = useState<(SearchResponse & { searchMode?: string }) | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchMode, setSearchMode] = useState<SearchMode>("auto");

  useEffect(() => {
    if (!query) return;

    setLoading(true);
    setError(null);

    const params = new URLSearchParams({ q: query });
    if (character) params.set("character", character);
    if (searchMode !== "auto") params.set("mode", searchMode);

    const apiKey = localStorage.getItem("anthropic_api_key");
    const headers: Record<string, string> = {};
    if (apiKey) headers["x-api-key"] = apiKey;

    fetch(`/api/search?${params}`, { headers })
      .then((res) => {
        if (!res.ok) throw new Error("Search failed");
        return res.json();
      })
      .then(setData)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [query, character, searchMode]);

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-100 py-6">
        <div className="max-w-4xl mx-auto px-4">
          <SearchBar
            initialQuery={query}
            initialCharacter={character}
          />
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Search mode selector */}
        <div className="flex items-center gap-2 mb-6">
          <span className="text-xs text-gray-400 uppercase tracking-wide">Search mode:</span>
          {(["auto", "semantic", "fts"] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setSearchMode(mode)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                searchMode === mode
                  ? "bg-purple-600 text-white"
                  : "bg-gray-100 text-gray-500 hover:bg-gray-200"
              }`}
            >
              {mode === "auto" ? "Auto (Hybrid)" : mode === "semantic" ? "Semantic" : "Keyword"}
            </button>
          ))}
          {data?.searchMode && !loading && (
            <span className="text-xs text-gray-400 ml-2">
              Used: {data.searchMode}
            </span>
          )}
        </div>

        {loading && (
          <div className="text-center py-12">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-purple-500 border-t-transparent" />
            <p className="text-gray-500 mt-4">Searching transcripts...</p>
          </div>
        )}

        {error && (
          <div className="text-center py-12">
            <p className="text-red-500">{error}</p>
          </div>
        )}

        {data && !loading && (
          <SearchResults
            results={data.results}
            query={query}
            aiPowered={data.aiPowered}
          />
        )}
      </div>
    </main>
  );
}

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-4 border-purple-500 border-t-transparent" />
        </div>
      }
    >
      <SearchContent />
    </Suspense>
  );
}
