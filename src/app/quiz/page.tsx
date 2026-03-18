"use client";

import { useState } from "react";
import Link from "next/link";
import type { QuizQuestion } from "@/lib/types";

export default function QuizPage() {
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [currentQ, setCurrentQ] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [showResult, setShowResult] = useState(false);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function generateQuiz() {
    setLoading(true);
    setError(null);
    setQuestions(null);
    setCurrentQ(0);
    setSelected(null);
    setScore(0);
    setShowResult(false);
    setFinished(false);

    try {
      const apiKey = localStorage.getItem("anthropic_api_key");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (apiKey) headers["x-api-key"] = apiKey;

      const res = await fetch("/api/quiz", { method: "POST", headers });
      if (!res.ok) throw new Error("Failed to generate quiz");
      const data = await res.json();
      setQuestions(data.questions);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate quiz");
    } finally {
      setLoading(false);
    }
  }

  function handleAnswer(index: number) {
    if (showResult || !questions) return;
    setSelected(index);
    setShowResult(true);
    if (index === questions[currentQ].correctAnswer) {
      setScore((s) => s + 1);
    }
  }

  function nextQuestion() {
    if (!questions) return;
    if (currentQ + 1 >= questions.length) {
      setFinished(true);
    } else {
      setCurrentQ((q) => q + 1);
      setSelected(null);
      setShowResult(false);
    }
  }

  const q = questions?.[currentQ];

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-100 py-6">
        <div className="max-w-3xl mx-auto px-4">
          <Link href="/" className="text-purple-500 hover:text-purple-700 text-sm">
            &larr; Back to Search
          </Link>
          <h1 className="text-3xl font-bold text-gray-800 mt-1">Friends Quiz</h1>
          <p className="text-gray-500 text-sm mt-1">
            AI-generated questions from real transcript data — different every time!
          </p>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 py-8">
        {!questions && !loading && (
          <div className="text-center py-16">
            <div className="text-6xl mb-6">🧠</div>
            <h2 className="text-2xl font-bold text-gray-800 mb-4">
              Ready to test your Friends knowledge?
            </h2>
            <p className="text-gray-500 mb-8">
              5 questions generated from over 60,000 lines of real dialogue.
              Every quiz is unique!
            </p>
            <button
              onClick={generateQuiz}
              className="bg-purple-600 hover:bg-purple-700 text-white px-8 py-3 rounded-xl text-lg font-medium transition-colors"
            >
              Generate Quiz
            </button>
          </div>
        )}

        {loading && (
          <div className="text-center py-16">
            <div className="inline-block animate-spin rounded-full h-10 w-10 border-4 border-purple-500 border-t-transparent" />
            <p className="text-gray-500 mt-4">
              Claude is crafting your quiz from real Friends transcripts...
            </p>
          </div>
        )}

        {error && (
          <div className="text-center py-16">
            <p className="text-red-500 mb-4">{error}</p>
            <button
              onClick={generateQuiz}
              className="bg-purple-600 hover:bg-purple-700 text-white px-6 py-2 rounded-lg"
            >
              Try Again
            </button>
          </div>
        )}

        {q && !finished && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8">
            <div className="flex items-center justify-between mb-6">
              <span className="text-sm text-gray-400">
                Question {currentQ + 1} of {questions!.length}
              </span>
              <span className="text-sm font-medium text-purple-600">
                Score: {score}/{currentQ + (showResult ? 1 : 0)}
              </span>
            </div>

            <h2 className="text-xl font-semibold text-gray-800 mb-6">
              {q.question}
            </h2>

            <div className="space-y-3">
              {q.options.map((option, i) => {
                let classes =
                  "w-full text-left px-5 py-3 rounded-lg border-2 transition-all ";
                if (!showResult) {
                  classes +=
                    "border-gray-200 hover:border-purple-300 hover:bg-purple-50 text-gray-700";
                } else if (i === q.correctAnswer) {
                  classes += "border-green-500 bg-green-50 text-green-800";
                } else if (i === selected && i !== q.correctAnswer) {
                  classes += "border-red-500 bg-red-50 text-red-800";
                } else {
                  classes += "border-gray-200 text-gray-400";
                }

                return (
                  <button
                    key={i}
                    onClick={() => handleAnswer(i)}
                    disabled={showResult}
                    className={classes}
                  >
                    <span className="font-medium mr-2">
                      {String.fromCharCode(65 + i)}.
                    </span>
                    {option}
                  </button>
                );
              })}
            </div>

            {showResult && (
              <div className="mt-6">
                <p
                  className={`text-sm font-medium ${selected === q.correctAnswer ? "text-green-600" : "text-red-600"}`}
                >
                  {selected === q.correctAnswer
                    ? "Correct!"
                    : "Incorrect!"}
                </p>
                <p className="text-sm text-gray-600 mt-1">{q.explanation}</p>
                <button
                  onClick={nextQuestion}
                  className="mt-4 bg-purple-600 hover:bg-purple-700 text-white px-6 py-2 rounded-lg transition-colors"
                >
                  {currentQ + 1 >= questions!.length
                    ? "See Results"
                    : "Next Question"}
                </button>
              </div>
            )}
          </div>
        )}

        {finished && (
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-8 text-center">
            <div className="text-6xl mb-4">
              {score >= 4 ? "🎉" : score >= 2 ? "👍" : "😅"}
            </div>
            <h2 className="text-3xl font-bold text-gray-800 mb-2">
              {score} / {questions!.length}
            </h2>
            <p className="text-gray-500 mb-6">
              {score >= 4
                ? "Amazing! You really know your Friends!"
                : score >= 2
                  ? "Not bad! You know your stuff."
                  : "Time to rewatch some episodes!"}
            </p>
            <button
              onClick={generateQuiz}
              className="bg-purple-600 hover:bg-purple-700 text-white px-8 py-3 rounded-xl text-lg font-medium transition-colors"
            >
              Play Again
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
