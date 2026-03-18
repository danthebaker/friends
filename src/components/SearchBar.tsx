"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";

const CHARACTERS = [
  "All",
  "Ross",
  "Rachel",
  "Monica",
  "Chandler",
  "Joey",
  "Phoebe",
];

const CHARACTER_COLORS: Record<string, string> = {
  Ross: "bg-blue-500",
  Rachel: "bg-pink-500",
  Monica: "bg-purple-500",
  Chandler: "bg-orange-500",
  Joey: "bg-red-500",
  Phoebe: "bg-yellow-500",
  All: "bg-gray-500",
};

export default function SearchBar({
  initialQuery = "",
  initialCharacter = "",
}: {
  initialQuery?: string;
  initialCharacter?: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [character, setCharacter] = useState(initialCharacter);
  const router = useRouter();

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    const params = new URLSearchParams({ q: query.trim() });
    if (character && character !== "All") params.set("character", character);
    router.push(`/search?${params.toString()}`);
  }

  return (
    <form onSubmit={handleSubmit} className="w-full max-w-2xl mx-auto">
      <div className="relative">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder='Search Friends quotes... (e.g., "we were on a break")'
          className="w-full px-6 py-4 text-lg rounded-full border-2 border-gray-200 focus:border-purple-500 focus:outline-none shadow-lg bg-white text-gray-900 placeholder-gray-400"
        />
        <button
          type="submit"
          className="absolute right-2 top-1/2 -translate-y-1/2 bg-purple-600 hover:bg-purple-700 text-white px-6 py-2 rounded-full transition-colors"
        >
          Search
        </button>
      </div>

      <div className="flex gap-2 mt-4 justify-center flex-wrap">
        {CHARACTERS.map((char) => (
          <button
            key={char}
            type="button"
            onClick={() => setCharacter(char === character ? "" : char)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-all ${
              char === character || (char === "All" && !character)
                ? `${CHARACTER_COLORS[char]} text-white shadow-md`
                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            {char}
          </button>
        ))}
      </div>
    </form>
  );
}
