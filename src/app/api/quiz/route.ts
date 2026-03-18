import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import Anthropic from "@anthropic-ai/sdk";

function getRandomLines(count: number) {
  const db = getDb();
  return db
    .prepare(
      `SELECT l.character, l.line, e.season, e.episode, e.title
       FROM lines l
       JOIN episodes e ON l.episode_id = e.id
       WHERE LENGTH(l.line) > 20 AND LENGTH(l.line) < 200
       AND l.character IN ('Ross', 'Rachel', 'Monica', 'Chandler', 'Joey', 'Phoebe')
       ORDER BY RANDOM()
       LIMIT ?`
    )
    .all(count) as {
    character: string;
    line: string;
    season: number;
    episode: number;
    title: string;
  }[];
}

export async function POST(request: NextRequest) {
  const apiKey =
    request.headers.get("x-api-key") || process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      { error: "API key required for quiz generation" },
      { status: 400 }
    );
  }

  try {
    // Get random lines to use as quiz material
    const sampleLines = getRandomLines(30);

    const client = new Anthropic({ apiKey });

    const response = await client.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 2000,
      messages: [
        {
          role: "user",
          content: `Using these real Friends TV show transcript lines as source material, create a fun 5-question multiple choice quiz that tests knowledge of the show. Each question should be different in style (e.g., "Who said this line?", "Which episode is this from?", "Complete the quote", "What was the context?").

Source lines:
${sampleLines.map((l) => `${l.character} (S${String(l.season).padStart(2, "0")}E${String(l.episode).padStart(2, "0")} - ${l.title}): "${l.line}"`).join("\n")}

Return ONLY a JSON array of 5 objects, each with:
- "question": the question text
- "options": array of 4 answer choices
- "correctAnswer": index (0-3) of the correct answer
- "explanation": a brief fun explanation of the answer

Make it fun and entertaining! Mix easy and hard questions.`,
        },
      ],
    });

    const content = response.content[0];
    if (content.type === "text") {
      // Extract JSON from response (handle markdown code blocks)
      let jsonText = content.text.trim();
      if (jsonText.startsWith("```")) {
        jsonText = jsonText.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "");
      }
      const questions = JSON.parse(jsonText);
      return NextResponse.json({ questions });
    }

    return NextResponse.json(
      { error: "Failed to generate quiz" },
      { status: 500 }
    );
  } catch (err) {
    console.error("Quiz generation error:", err);
    return NextResponse.json(
      { error: "Quiz generation failed" },
      { status: 500 }
    );
  }
}
