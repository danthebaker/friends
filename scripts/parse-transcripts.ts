import * as cheerio from "cheerio";
import { readFileSync, writeFileSync, readdirSync } from "fs";
import { join } from "path";

const RAW_DIR = join(__dirname, "..", "data", "raw");
const DATA_DIR = join(__dirname, "..", "data");

interface ParsedLine {
  character: string;
  line: string;
  sceneContext: string;
  lineNumber: number;
}

interface ParsedEpisode {
  season: number;
  episode: number;
  title: string;
  sourceUrl: string;
  lines: ParsedLine[];
}

// Character name normalization map
const CHARACTER_ALIASES: Record<string, string> = {
  MNCA: "Monica",
  MONICA: "Monica",
  "MONICA GELLER": "Monica",
  "MONICA GELLER-BING": "Monica",
  MON: "Monica",
  ROSS: "Ross",
  "ROSS GELLER": "Ross",
  RACH: "Rachel",
  RACHEL: "Rachel",
  "RACHEL GREEN": "Rachel",
  CHAN: "Chandler",
  CHANDLER: "Chandler",
  "CHANDLER BING": "Chandler",
  BING: "Chandler",
  JOEY: "Joey",
  "JOEY TRIBBIANI": "Joey",
  JOE: "Joey",
  PHOE: "Phoebe",
  PHOEBE: "Phoebe",
  "PHOEBE BUFFAY": "Phoebe",
  PHBS: "Phoebe",
  JANICE: "Janice",
  GUNTHER: "Gunther",
  MIKE: "Mike",
  RICHARD: "Richard",
  EMILY: "Emily",
  CAROL: "Carol",
  SUSAN: "Susan",
  BEN: "Ben",
  JACK: "Jack",
  JUDY: "Judy",
  MR: "Mr. Heckles",
  "MR.": "Mr. Heckles",
  "MR. HECKLES": "Mr. Heckles",
  FRANK: "Frank Jr.",
  "FRANK JR": "Frank Jr.",
  "FRANK JR.": "Frank Jr.",
  TAG: "Tag",
  DAVID: "David",
  PETE: "Pete",
  ELIZABETH: "Elizabeth",
  MONA: "Mona",
  CHARLIE: "Charlie",
  PAUL: "Paul",
  URSULA: "Ursula",
  ESTELLE: "Estelle",
  JILL: "Jill",
  AMY: "Amy",
  SANDRA: "Sandra",
  LEONARD: "Leonard",
  ALL: "All",
  EVERYONE: "All",
  BOTH: "Both",
};

function normalizeCharacter(name: string): string {
  const cleaned = name
    .toUpperCase()
    .replace(/[:\s]+$/, "")
    .trim();
  return CHARACTER_ALIASES[cleaned] || titleCase(cleaned);
}

function titleCase(s: string): string {
  return s
    .toLowerCase()
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function cleanDialogue(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/^\s*:\s*/, "")
    .trim();
}

function parseTranscript(
  html: string,
  season: number,
  episode: number,
  sourceUrl: string
): ParsedEpisode {
  const $ = cheerio.load(html);

  // Try to extract title from the page
  let title = "";
  const titleEl =
    $("title").text() ||
    $("h1").first().text() ||
    $("b").first().text() ||
    "";
  // Clean up the title - often formatted as "The One Where..." or "Episode XXX"
  title = titleEl
    .replace(/^friends\s*-?\s*/i, "")
    .replace(/^\d+\s*-?\s*/, "")
    .replace(/episode\s*\d+\s*-?\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!title || title.length > 100) {
    title = `Season ${season}, Episode ${episode}`;
  }

  const lines: ParsedLine[] = [];
  let currentScene = "";
  let lineNumber = 0;

  // Get the text content, preserving structure
  // The transcripts use <b> or <strong> for character names
  const body = $("body").html() || $.html() || "";

  // Split by <br>, <p>, or newlines to process line by line
  const rawLines = body
    .split(/<br\s*\/?>/gi)
    .join("\n")
    .split(/<\/p>/gi)
    .join("\n")
    .split("\n");

  for (const rawLine of rawLines) {
    const line$ = cheerio.load(rawLine);
    const text = line$.text().trim();

    if (!text) continue;

    // Check for scene directions
    const sceneMatch = text.match(/^\[Scene[:\s]+(.*?)\]$/i);
    if (sceneMatch) {
      currentScene = sceneMatch[1].trim();
      continue;
    }

    // Also catch scene markers in other formats
    const sceneMatch2 = text.match(/^\[(.*(?:apartment|coffee house|central perk|hospital|office|room|kitchen|hallway|bedroom|bathroom|lobby|street|restaurant|bar|museum|airport|church|park|beach|studio|set|stage|balcony|roof).*)\]$/i);
    if (sceneMatch2) {
      currentScene = sceneMatch2[1].trim();
      continue;
    }

    // Strategy 1: Look for bold/strong tags containing character names
    const boldMatch = rawLine.match(
      /<b[^>]*>\s*([A-Z][A-Za-z\s.'"]+?)\s*:?\s*<\/b[^>]*>\s*:?\s*(.*)/is
    );
    const strongMatch = rawLine.match(
      /<strong[^>]*>\s*([A-Z][A-Za-z\s.'"]+?)\s*:?\s*<\/strong[^>]*>\s*:?\s*(.*)/is
    );

    let match = boldMatch || strongMatch;

    // Strategy 2: Plain text "CHARACTERNAME:" pattern (used in many S02, S09, S10 episodes)
    // Match ALL CAPS name followed by colon, or Title Case name followed by colon
    if (!match) {
      const plainMatch = text.match(
        /^([A-Z]{2,}(?:\s+[A-Z]{2,})?(?:\s*,\s*[A-Z]{2,}(?:\s+[A-Z]{2,})?)*)\s*:\s*(.+)/
      );
      if (plainMatch) {
        // Verify it looks like a character name and not a scene direction
        const possibleName = plainMatch[1].trim();
        if (possibleName.length <= 30 && !possibleName.match(/^SCENE|WRITTEN|TELEPLAY|STORY|NOTE|COLD|COMMERCIAL|CLOSING|OPENING|CUT|FADE|TITLE/i)) {
          match = plainMatch;
        }
      }
    }

    // Strategy 3: Title case "Name:" pattern (used in S10 episodes on livesinabox)
    if (!match) {
      const titleCaseMatch = text.match(
        /^((?:Ross|Rachel|Monica|Chandler|Joey|Phoebe|Janice|Gunther|Mike|Richard|Emily|Carol|Susan|Ben|Jack|Judy|Frank|Tag|David|Pete|Elizabeth|Mona|Charlie|Paul|Ursula|Estelle|Jill|Amy|Sandra|All)(?:\s+(?:and|&)\s+(?:Ross|Rachel|Monica|Chandler|Joey|Phoebe|Janice|Gunther|Mike|Richard|Emily|Carol|Susan|Ben|Jack|Judy|Frank|Tag|David|Pete|Elizabeth|Mona|Charlie|Paul|Ursula|Estelle|Jill|Amy|Sandra|All))?)\s*:\s*(.+)/i
      );
      if (titleCaseMatch) {
        match = titleCaseMatch;
      }
    }

    if (match) {
      const charName = match[1].trim();
      let dialogue = match === boldMatch || match === strongMatch
        ? cheerio.load(match[2]).text().trim()
        : match[2].trim();

      // Skip if the "character name" is actually a scene direction or too long
      if (charName.length > 30 || charName.match(/^\[|scene|written by|teleplay|story by|note|cold open|commercial|closing|opening|end|cut to|fade/i)) {
        continue;
      }

      // Clean up dialogue - remove stage directions in parentheses at the start
      dialogue = cleanDialogue(dialogue);

      if (dialogue) {
        lineNumber++;
        lines.push({
          character: normalizeCharacter(charName),
          line: dialogue,
          sceneContext: currentScene,
          lineNumber,
        });
      }
    }
  }

  return { season, episode, title, sourceUrl, lines };
}

function main() {
  // Load manifest
  const manifest = JSON.parse(
    readFileSync(join(DATA_DIR, "manifest.json"), "utf-8")
  );

  const episodes: ParsedEpisode[] = [];
  let totalLines = 0;
  const characterCounts: Record<string, number> = {};

  for (const entry of manifest) {
    const filepath = join(RAW_DIR, entry.filename);
    try {
      const html = readFileSync(filepath, "utf-8");
      const parsed = parseTranscript(
        html,
        entry.season,
        entry.episode,
        entry.url
      );

      // Use manifest title if parser couldn't find a good one
      if (
        parsed.title.startsWith("Season ") &&
        entry.title &&
        entry.title.length > 3
      ) {
        parsed.title = entry.title;
      }

      episodes.push(parsed);
      totalLines += parsed.lines.length;

      for (const line of parsed.lines) {
        characterCounts[line.character] =
          (characterCounts[line.character] || 0) + 1;
      }

      console.log(
        `Parsed S${String(entry.season).padStart(2, "0")}E${String(entry.episode).padStart(2, "0")}: ${parsed.title} (${parsed.lines.length} lines)`
      );
    } catch (err) {
      console.error(`Failed to parse ${entry.filename}:`, err);
    }
  }

  // Save parsed data
  writeFileSync(
    join(DATA_DIR, "episodes.json"),
    JSON.stringify(episodes, null, 2)
  );

  console.log(`\n=== Summary ===`);
  console.log(`Episodes parsed: ${episodes.length}`);
  console.log(`Total dialogue lines: ${totalLines}`);
  console.log(`\nTop characters by line count:`);

  const sorted = Object.entries(characterCounts).sort((a, b) => b[1] - a[1]);
  for (const [char, count] of sorted.slice(0, 20)) {
    console.log(`  ${char}: ${count}`);
  }
}

main();
