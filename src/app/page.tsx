import SearchBar from "@/components/SearchBar";
import Link from "next/link";

const EXAMPLE_SEARCHES = [
  "we were on a break",
  "pivot",
  "how you doin",
  "smelly cat",
  "my sandwich",
  "could I BE any more",
  "unagi",
  "seven seven seven",
];

export default function Home() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-purple-50 to-white">
      <div className="max-w-4xl mx-auto px-4 pt-20 pb-12">
        <div className="text-center mb-12">
          <h1 className="text-6xl font-bold mb-4">
            <span className="text-red-500">F</span>
            <span className="text-orange-500">R</span>
            <span className="text-yellow-500">I</span>
            <span className="text-green-500">E</span>
            <span className="text-blue-500">N</span>
            <span className="text-purple-500">D</span>
            <span className="text-pink-500">S</span>
          </h1>
          <p className="text-gray-500 text-lg">
            Search every line from all 236 episodes &middot; 10 seasons &middot;
            60,000+ lines of dialogue
          </p>
        </div>

        <SearchBar />

        <div className="mt-8 text-center">
          <p className="text-sm text-gray-400 mb-3">Try searching for:</p>
          <div className="flex flex-wrap justify-center gap-2">
            {EXAMPLE_SEARCHES.map((example) => (
              <Link
                key={example}
                href={`/search?q=${encodeURIComponent(example)}`}
                className="px-3 py-1.5 bg-white border border-gray-200 rounded-full text-sm text-gray-600 hover:border-purple-300 hover:text-purple-600 transition-colors"
              >
                &ldquo;{example}&rdquo;
              </Link>
            ))}
          </div>
        </div>

        <div className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-6">
          <Link
            href="/analytics"
            className="bg-white rounded-xl p-6 shadow-sm border border-gray-100 hover:shadow-md transition-shadow group"
          >
            <div className="text-3xl mb-3">📊</div>
            <h3 className="font-semibold text-gray-800 group-hover:text-purple-600 transition-colors">
              Analytics
            </h3>
            <p className="text-sm text-gray-500 mt-1">
              Word counts, character stats, and phrase frequency across all
              episodes
            </p>
          </Link>

          <Link
            href="/quiz"
            className="bg-white rounded-xl p-6 shadow-sm border border-gray-100 hover:shadow-md transition-shadow group"
          >
            <div className="text-3xl mb-3">🧠</div>
            <h3 className="font-semibold text-gray-800 group-hover:text-purple-600 transition-colors">
              Friends Quiz
            </h3>
            <p className="text-sm text-gray-500 mt-1">
              AI-generated quiz that&apos;s different every time. Test your Friends
              knowledge!
            </p>
          </Link>

          <Link
            href="/episodes"
            className="bg-white rounded-xl p-6 shadow-sm border border-gray-100 hover:shadow-md transition-shadow group"
          >
            <div className="text-3xl mb-3">📺</div>
            <h3 className="font-semibold text-gray-800 group-hover:text-purple-600 transition-colors">
              Browse Episodes
            </h3>
            <p className="text-sm text-gray-500 mt-1">
              Read full transcripts from every episode across all 10 seasons
            </p>
          </Link>
        </div>
      </div>
    </main>
  );
}
