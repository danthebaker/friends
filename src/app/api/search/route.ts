import { NextRequest, NextResponse } from "next/server";
import { ftsSearch, aiSearch } from "@/lib/search";
import { vectorSearch, isEmbeddingsAvailable } from "@/lib/vector-search";
import type { SearchResponse } from "@/lib/types";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const query = searchParams.get("q")?.trim();
  const character = searchParams.get("character") || null;
  const apiKey =
    request.headers.get("x-api-key") || process.env.ANTHROPIC_API_KEY;
  const useAi = searchParams.get("ai") !== "false" && !!apiKey;
  const mode = searchParams.get("mode"); // "semantic", "ai", "fts", or null (auto)

  if (!query) {
    return NextResponse.json(
      { error: "Query parameter 'q' is required" },
      { status: 400 }
    );
  }

  try {
    let results;
    let aiPowered = false;
    let searchMode = "fts";

    if (mode === "semantic" && isEmbeddingsAvailable()) {
      results = await vectorSearch(query, character);
      searchMode = "semantic";
    } else if (mode === "fts") {
      results = ftsSearch(query, character);
    } else if (useAi && apiKey) {
      // Default: AI search with FTS fallback, or semantic+AI hybrid
      try {
        if (isEmbeddingsAvailable()) {
          // Hybrid: run vector search + FTS, merge results
          const [vectorResults, ftsResults] = await Promise.all([
            vectorSearch(query, character, 20),
            ftsSearch(query, character, 20),
          ]);
          // Merge: vector results first, then FTS results not already included
          const seenIds = new Set(vectorResults.map((r) => r.lineId));
          results = [
            ...vectorResults,
            ...ftsResults.filter((r) => !seenIds.has(r.lineId)),
          ].slice(0, 30);
          searchMode = "hybrid";
          aiPowered = true;
        } else {
          results = await aiSearch(query, character, apiKey);
          aiPowered = true;
          searchMode = "ai";
        }
      } catch (err) {
        console.error("AI search failed, falling back to FTS:", err);
        results = ftsSearch(query, character);
      }
    } else if (isEmbeddingsAvailable()) {
      // No API key but embeddings available - use semantic
      results = await vectorSearch(query, character);
      searchMode = "semantic";
    } else {
      results = ftsSearch(query, character);
    }

    const response: SearchResponse = {
      results,
      query,
      character,
      totalResults: results.length,
      aiPowered,
    };

    return NextResponse.json({ ...response, searchMode });
  } catch (err) {
    console.error("Search error:", err);
    return NextResponse.json(
      { error: "Search failed" },
      { status: 500 }
    );
  }
}
