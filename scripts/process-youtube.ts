import Database from "better-sqlite3";
import { YoutubeTranscript } from "youtube-transcript";
import { join } from "path";

const DB_PATH = join(__dirname, "..", "data", "friends.db");
const YOUTUBE_API_KEY = process.env.YOUTUBE_API_KEY || "";

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// ─── Reaction video detection ───

const REACTION_PATTERNS = [
  /react(ion|s|ing)?/i,
  /rewatch/i,
  /commentary/i,
  /first\s*time\s*watch/i,
  /watching.*for.*first/i,
  /podcast/i,
  /review/i,
  /breakdown/i,
  /explained/i,
  /analysis/i,
  /recap/i,
  /discussion/i,
  /talk(ing)?\s*(about|over)/i,
  /disenFRIENDSchised/i,
];

const REACTION_CHANNEL_PATTERNS = [
  /react/i,
  /rewatch/i,
  /podcast/i,
  /review/i,
  /misfits/i,
  /reel\s*rejects/i,
  /trophy\s*reacts/i,
  /reeloz/i,
];

function isReactionVideo(title: string, channelName: string): boolean {
  for (const pat of REACTION_PATTERNS) {
    if (pat.test(title)) return true;
  }
  for (const pat of REACTION_CHANNEL_PATTERNS) {
    if (pat.test(channelName)) return true;
  }
  if (/lego|animation|shorts?$/i.test(title) || /#shorts/i.test(title)) return true;
  return false;
}

// ─── YouTube API ───

interface YouTubeSearchResult {
  videoId: string;
  title: string;
  channelTitle: string;
}

async function searchYouTube(
  query: string,
  maxResults = 5
): Promise<YouTubeSearchResult[]> {
  if (!YOUTUBE_API_KEY) {
    throw new Error("YOUTUBE_API_KEY required for video discovery");
  }
  const params = new URLSearchParams({
    part: "snippet",
    q: query,
    type: "video",
    maxResults: String(maxResults),
    key: YOUTUBE_API_KEY,
  });
  const res = await fetch(
    `https://www.googleapis.com/youtube/v3/search?${params}`
  );
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`YouTube API error: ${res.status} ${err}`);
  }
  const data = await res.json();
  return (data.items || []).map(
    (item: {
      id: { videoId: string };
      snippet: { title: string; channelTitle: string };
    }) => ({
      videoId: item.id.videoId,
      title: item.snippet.title,
      channelTitle: item.snippet.channelTitle,
    })
  );
}

// ─── Captions ───

interface CaptionEntry {
  text: string;
  startSeconds: number;
  durationSeconds: number;
}

async function fetchCaptions(videoId: string): Promise<CaptionEntry[]> {
  try {
    const transcript = await YoutubeTranscript.fetchTranscript(videoId);
    return transcript.map((entry) => ({
      text: entry.text
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/<[^>]*>/g, "")
        .trim(),
      startSeconds: entry.offset / 1000,
      durationSeconds: entry.duration / 1000,
    }));
  } catch (err) {
    console.error(
      `    Failed to fetch captions for ${videoId}:`,
      err instanceof Error ? err.message : err
    );
    return [];
  }
}

// ─── Text matching utilities ───

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const STOP_WORDS = new Set([
  "the", "is", "at", "it", "to", "and", "or", "of", "in", "on", "for",
  "be", "am", "are", "was", "were", "been", "do", "did", "does", "have",
  "has", "had", "will", "would", "could", "should", "may", "might",
  "not", "no", "yes", "so", "but", "if", "then", "that", "this",
  "thats", "its", "im", "he", "she", "we", "they", "you", "me", "my",
  "your", "his", "her", "our", "just", "oh", "well", "like", "yeah",
  "okay", "ok", "right", "know", "got", "get", "go", "going", "come",
  "can", "what", "how", "who", "why", "when", "where", "all", "up",
  "out", "about", "with", "from", "here", "there",
]);

function getSignificantWords(text: string): string[] {
  return normalizeText(text)
    .split(" ")
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
}

function textSimilarity(a: string, b: string): number {
  const wordsA = getSignificantWords(a);
  const wordsB = getSignificantWords(b);
  if (wordsA.length === 0 || wordsB.length === 0) return 0;

  const setA = new Set(wordsA);
  const setB = new Set(wordsB);

  let intersection = 0;
  for (const w of setA) {
    if (setB.has(w)) intersection++;
  }

  if (intersection === 0) return 0;
  const minLen = Math.min(setA.size, setB.size);
  if (intersection < 2 && minLen > 2) return 0;

  const union = new Set([...setA, ...setB]).size;
  return intersection / union;
}

function substringMatch(a: string, b: string): number {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (na.length < 10 || nb.length < 10) return 0;

  if (nb.includes(na)) {
    const sigWords = getSignificantWords(a);
    return sigWords.length >= 2 ? 0.85 : 0;
  }
  if (na.includes(nb)) {
    const sigWords = getSignificantWords(b);
    return sigWords.length >= 2 ? 0.65 : 0;
  }
  return 0;
}

// ─── Line-to-caption matching ───

interface LineToMatch {
  id: number;
  line: string;
  lineNumber: number;
  episodeId?: number;
}

interface MatchResult {
  lineId: number;
  startSeconds: number;
  confidence: number;
  youtubeVideoId: number;
}

function matchLinesToCaptions(
  lines: LineToMatch[],
  captions: CaptionEntry[],
  youtubeVideoId: number,
  enforceOrder = true
): MatchResult[] {
  if (captions.length === 0 || lines.length === 0) return [];

  const results: MatchResult[] = [];

  // Build sliding windows of combined caption text
  interface CaptionWindow {
    text: string;
    startSeconds: number;
  }

  const windows: CaptionWindow[] = [];
  for (let i = 0; i < captions.length; i++) {
    windows.push({ text: captions[i].text, startSeconds: captions[i].startSeconds });
    if (i + 1 < captions.length) {
      windows.push({
        text: captions[i].text + " " + captions[i + 1].text,
        startSeconds: captions[i].startSeconds,
      });
    }
    if (i + 2 < captions.length) {
      windows.push({
        text: captions[i].text + " " + captions[i + 1].text + " " + captions[i + 2].text,
        startSeconds: captions[i].startSeconds,
      });
    }
  }

  let minCaptionTime = 0;

  for (const line of lines) {
    let bestScore = 0;
    let bestWindow: CaptionWindow | null = null;

    const cleanLine = line.line.replace(/\([^)]*\)/g, "").trim();
    if (cleanLine.length < 3) continue;

    for (const window of windows) {
      if (enforceOrder && window.startSeconds < minCaptionTime - 5) continue;

      const sim = textSimilarity(cleanLine, window.text);
      const sub = substringMatch(cleanLine, window.text);
      const score = Math.max(sim, sub);

      if (score > bestScore) {
        bestScore = score;
        bestWindow = window;
      }
    }

    if (bestWindow && bestScore >= 0.35) {
      results.push({
        lineId: line.id,
        startSeconds: bestWindow.startSeconds,
        confidence: bestScore,
        youtubeVideoId,
      });
      if (enforceOrder) minCaptionTime = bestWindow.startSeconds;
    }
  }

  return results;
}

// ─── Identify which episodes a video's captions match ───
// Uses FTS5 to quickly find candidate episodes, then does detailed matching

function findMatchingEpisodes(
  db: Database.Database,
  captions: CaptionEntry[]
): { episodeId: number; season: number; episode: number; matchCount: number }[] {
  if (captions.length === 0) return [];

  // Extract distinctive phrases from captions to search against our transcript
  // Sample ~20 captions spread across the video
  const sampleSize = Math.min(20, captions.length);
  const step = Math.max(1, Math.floor(captions.length / sampleSize));
  const sampled: CaptionEntry[] = [];
  for (let i = 0; i < captions.length && sampled.length < sampleSize; i += step) {
    const sig = getSignificantWords(captions[i].text);
    if (sig.length >= 2) sampled.push(captions[i]);
  }

  // Search each sampled caption against our FTS index
  const episodeHits = new Map<number, number>();

  for (const cap of sampled) {
    const words = getSignificantWords(cap.text);
    if (words.length < 2) continue;

    // Build FTS query from significant words
    const ftsQuery = words.slice(0, 4).map((w) => `"${w}"`).join(" ");

    try {
      const rows = db
        .prepare(
          `SELECT DISTINCT l.episode_id
           FROM lines_fts
           JOIN lines l ON lines_fts.rowid = l.id
           WHERE lines_fts MATCH ?
           LIMIT 10`
        )
        .all(ftsQuery) as { episode_id: number }[];

      for (const row of rows) {
        episodeHits.set(row.episode_id, (episodeHits.get(row.episode_id) || 0) + 1);
      }
    } catch {
      // FTS query might fail on certain inputs - skip
    }
  }

  // Return episodes that got multiple hits, sorted by hit count
  const results: { episodeId: number; season: number; episode: number; matchCount: number }[] = [];

  for (const [episodeId, hitCount] of episodeHits) {
    if (hitCount >= 2) {
      const ep = db
        .prepare("SELECT season, episode FROM episodes WHERE id = ?")
        .get(episodeId) as { season: number; episode: number } | undefined;
      if (ep) {
        results.push({ episodeId, season: ep.season, episode: ep.episode, matchCount: hitCount });
      }
    }
  }

  results.sort((a, b) => b.matchCount - a.matchCount);
  return results;
}

// ─── Save a video and its captions to DB ───

function saveVideoWithCaptions(
  db: Database.Database,
  videoId: string,
  title: string,
  channel: string,
  episodeId: number | null,
  videoType: "episode" | "clip",
  captions: CaptionEntry[]
): number | null {
  // Check if video already exists
  const existing = db
    .prepare("SELECT id FROM youtube_videos WHERE video_id = ?")
    .get(videoId) as { id: number } | undefined;

  if (existing) return existing.id;

  const result = db
    .prepare(
      `INSERT INTO youtube_videos (video_id, episode_id, video_title, channel_name, video_type)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(videoId, episodeId, title, channel, videoType);

  const dbVideoId = result.lastInsertRowid as number;

  // Save captions
  if (captions.length > 0) {
    const insertCaption = db.prepare(
      `INSERT INTO youtube_captions (youtube_video_id, text, start_seconds, duration_seconds)
       VALUES (?, ?, ?, ?)`
    );

    db.transaction(() => {
      for (const cap of captions) {
        insertCaption.run(dbVideoId, cap.text, cap.startSeconds, cap.durationSeconds);
      }
    })();
  }

  return dbVideoId;
}

// ─── Save line timestamp matches ───

function saveMatches(db: Database.Database, matches: MatchResult[]) {
  const insert = db.prepare(
    `INSERT OR IGNORE INTO line_timestamps (line_id, youtube_video_id, start_seconds, confidence)
     VALUES (?, ?, ?, ?)`
  );

  db.transaction(() => {
    for (const m of matches) {
      insert.run(m.lineId, m.youtubeVideoId, m.startSeconds, m.confidence);
    }
  })();
}

// ─── Verify captions against a specific episode's transcript ───

function verifyAgainstEpisode(
  captions: CaptionEntry[],
  episodeLines: { line: string }[]
): { matchRate: number; matchedCount: number; sampledCount: number } {
  if (captions.length === 0 || episodeLines.length === 0) {
    return { matchRate: 0, matchedCount: 0, sampledCount: 0 };
  }

  const captionBlob = normalizeText(captions.map((c) => c.text).join(" "));

  const usableLines = episodeLines.filter((l) => getSignificantWords(l.line).length >= 3);
  const sampleSize = Math.min(30, usableLines.length);
  if (sampleSize === 0) return { matchRate: 0, matchedCount: 0, sampledCount: 0 };

  const step = Math.floor(usableLines.length / sampleSize);
  let matched = 0;
  for (let i = 0; i < sampleSize; i++) {
    const line = usableLines[Math.min(i * step, usableLines.length - 1)];
    const sigWords = getSignificantWords(line.line);
    if (sigWords.length === 0) continue;

    let wordsFound = 0;
    for (const word of sigWords) {
      if (captionBlob.includes(word)) wordsFound++;
    }
    if (wordsFound / sigWords.length >= 0.5) matched++;
  }

  return { matchRate: matched / sampleSize, matchedCount: matched, sampledCount: sampleSize };
}

// ─── Command: discover (full episodes) ───

async function discoverVideos(db: Database.Database) {
  console.log("\n=== Discovering full episode videos ===\n");

  const episodes = db
    .prepare(
      `SELECT e.id, e.season, e.episode, e.title
       FROM episodes e
       WHERE NOT EXISTS (
         SELECT 1 FROM youtube_videos yv
         WHERE yv.episode_id = e.id AND yv.video_type = 'episode'
       )
       ORDER BY e.season, e.episode`
    )
    .all() as { id: number; season: number; episode: number; title: string }[];

  console.log(`${episodes.length} episodes need YouTube videos\n`);

  let found = 0;

  for (const ep of episodes) {
    const epCode = `S${String(ep.season).padStart(2, "0")}E${String(ep.episode).padStart(2, "0")}`;
    const query = `Friends ${epCode} "${ep.title}" full episode -reaction -commentary -rewatch -podcast`;

    const episodeLines = db
      .prepare("SELECT line FROM lines WHERE episode_id = ? ORDER BY line_number")
      .all(ep.id) as { line: string }[];

    try {
      const results = await searchYouTube(query, 5);
      const filtered = results.filter((r) => !isReactionVideo(r.title, r.channelTitle));

      let accepted = 0;
      for (const r of filtered) {
        console.log(`  ${epCode}: Checking [${r.videoId}] "${r.title.slice(0, 60)}"...`);

        const captions = await fetchCaptions(r.videoId);
        if (captions.length === 0) {
          console.log(`    No captions, skipping`);
          await sleep(500);
          continue;
        }

        const v = verifyAgainstEpisode(captions, episodeLines);
        const pct = (v.matchRate * 100).toFixed(0);

        if (v.matchRate >= 0.15) {
          const dbId = saveVideoWithCaptions(db, r.videoId, r.title, r.channelTitle, ep.id, "episode", captions);
          if (dbId) {
            console.log(`    ACCEPTED (${pct}% match, ${v.matchedCount}/${v.sampledCount} lines, ${captions.length} captions)`);
            accepted++;
          }
        } else {
          console.log(`    REJECTED (${pct}% match, ${v.matchedCount}/${v.sampledCount} lines)`);
        }

        await sleep(500);
      }

      if (accepted > 0) found++;
      console.log(`  ${epCode}: ${accepted > 0 ? `Accepted ${accepted}` : "No videos passed verification"}\n`);
      await sleep(200);
    } catch (err) {
      console.error(`  ${epCode}: Failed:`, err instanceof Error ? err.message : err);
      if (String(err).includes("403")) {
        console.error("  API quota exceeded. Stopping.");
        break;
      }
    }
  }

  console.log(`\nDiscovered videos for ${found} episodes`);
}

// ─── Command: discover-clips ───

// Clip search queries: character moments, famous scenes, running gags
const CLIP_QUERIES = [
  // Character-specific
  "Friends Ross pivot",
  "Friends Ross we were on a break",
  "Friends Ross keyboard",
  "Friends Ross leather pants",
  "Friends Ross sandwich my sandwich",
  "Friends Ross tan",
  "Friends Ross unagi",
  "Friends Ross fine",
  "Friends Rachel gets off plane",
  "Friends Rachel haircut scene",
  "Friends Rachel Green interview",
  "Friends Rachel birthday cake",
  "Friends Monica competitive",
  "Friends Monica clean",
  "Friends Monica rules",
  "Friends Monica Chandler proposal",
  "Friends Monica head turkey",
  "Friends Chandler could this be",
  "Friends Chandler sarcastic",
  "Friends Chandler in a box",
  "Friends Chandler job",
  "Friends Chandler Yemen",
  "Friends Chandler third nipple",
  "Friends Joey how you doin",
  "Friends Joey doesn't share food",
  "Friends Joey moo point",
  "Friends Joey audition",
  "Friends Joey wearing all Chandler's clothes",
  "Friends Joey fridge",
  "Friends Joey speaking french",
  "Friends Phoebe smelly cat",
  "Friends Phoebe lobster",
  "Friends Phoebe running",
  "Friends Phoebe mugged Ross",
  "Friends Phoebe name change",
  "Friends Phoebe guitar lessons",
  // Famous scenes
  "Friends trivia game apartment",
  "Friends thanksgiving football",
  "Friends ugly naked guy",
  "Friends Bamboozled game",
  "Friends couch pivot staircase",
  "Friends seven seven seven",
  "Friends wedding Vegas",
  "Friends London wedding",
  "Friends prom video",
  "Friends beach house jellyfish",
  "Friends central perk couch",
  "Friends Richard Monica",
  "Friends Emily wedding wrong name",
  "Friends airport Rachel Ross",
  "Friends last episode final scene",
  "Friends baby Emma first time",
  "Friends adoption twins",
  // Compilations of scenes
  "Friends best moments season 1",
  "Friends best moments season 2",
  "Friends best moments season 3",
  "Friends best moments season 4",
  "Friends best moments season 5",
  "Friends best moments season 6",
  "Friends best moments season 7",
  "Friends best moments season 8",
  "Friends best moments season 9",
  "Friends best moments season 10",
  "Friends funniest scenes",
  "Friends best Ross moments",
  "Friends best Chandler moments",
  "Friends best Joey moments",
  "Friends best Monica moments",
  "Friends best Rachel moments",
  "Friends best Phoebe moments",
  // Iconic lines
  "Friends oh my god Janice",
  "Friends they don't know that we know",
  "Friends paper rock scissors fire water balloon",
  "Friends could I be wearing any more clothes",
  "Friends holidays armadillo",
];

async function discoverClips(db: Database.Database) {
  console.log("\n=== Discovering clip videos ===\n");
  console.log("Searching for Friends clips and matching against all transcripts.\n");

  // Filter out queries for videos we've already found
  const existingVideoIds = new Set(
    (db.prepare("SELECT video_id FROM youtube_videos").all() as { video_id: string }[]).map(
      (r) => r.video_id
    )
  );

  let totalAccepted = 0;
  let totalSearches = 0;
  let totalLinesMatched = 0;

  for (const query of CLIP_QUERIES) {
    console.log(`Searching: "${query}"`);
    totalSearches++;

    try {
      const results = await searchYouTube(query + " -reaction -commentary", 3);
      const filtered = results.filter(
        (r) => !isReactionVideo(r.title, r.channelTitle) && !existingVideoIds.has(r.videoId)
      );

      if (filtered.length === 0) {
        console.log(`  No new videos\n`);
        await sleep(200);
        continue;
      }

      for (const r of filtered) {
        console.log(`  Checking [${r.videoId}] "${r.title.slice(0, 65)}"...`);

        const captions = await fetchCaptions(r.videoId);
        if (captions.length === 0) {
          console.log(`    No captions, skipping`);
          await sleep(500);
          continue;
        }

        // Find which episodes this clip matches
        const matchingEpisodes = findMatchingEpisodes(db, captions);

        if (matchingEpisodes.length === 0) {
          console.log(`    No matching episodes found in transcript`);
          await sleep(500);
          continue;
        }

        // Pick the top episode (most FTS hits) as the primary
        const bestEp = matchingEpisodes[0];
        console.log(
          `    Best match: S${String(bestEp.season).padStart(2, "0")}E${String(bestEp.episode).padStart(2, "0")} (${bestEp.matchCount} FTS hits)`
        );

        // Save the video as a clip
        const dbVideoId = saveVideoWithCaptions(
          db,
          r.videoId,
          r.title,
          r.channelTitle,
          bestEp.episodeId, // primary episode association (nullable but useful for context)
          "clip",
          captions
        );

        if (!dbVideoId) {
          console.log(`    Already in DB`);
          await sleep(500);
          continue;
        }

        existingVideoIds.add(r.videoId);

        // Now do detailed line matching against the top matching episodes
        let totalMatches = 0;
        for (const ep of matchingEpisodes.slice(0, 3)) {
          const lines = db
            .prepare(
              "SELECT id, line, line_number FROM lines WHERE episode_id = ? ORDER BY line_number"
            )
            .all(ep.episodeId) as LineToMatch[];

          // For clips, don't enforce monotonic ordering since the clip
          // might show scenes out of episode order
          const matches = matchLinesToCaptions(lines, captions, dbVideoId, false);

          if (matches.length > 0) {
            saveMatches(db, matches);
            totalMatches += matches.length;
            console.log(
              `    Matched ${matches.length} lines from S${String(ep.season).padStart(2, "0")}E${String(ep.episode).padStart(2, "0")}`
            );
          }
        }

        if (totalMatches > 0) {
          console.log(`    ACCEPTED: ${totalMatches} total line matches`);
          totalAccepted++;
          totalLinesMatched += totalMatches;
        } else {
          console.log(`    No detailed line matches found`);
        }

        await sleep(500);
      }

      console.log();
      await sleep(200);
    } catch (err) {
      console.error(`  Search failed:`, err instanceof Error ? err.message : err);
      if (String(err).includes("403")) {
        console.error("  API quota exceeded. Stopping.");
        break;
      }
    }
  }

  console.log(`\n=== Clip discovery complete ===`);
  console.log(`  Searches: ${totalSearches}/${CLIP_QUERIES.length}`);
  console.log(`  Videos accepted: ${totalAccepted}`);
  console.log(`  Lines matched: ${totalLinesMatched}`);
}

// ─── Command: match (re-match all videos against transcripts) ───

async function matchAllVideos(db: Database.Database) {
  console.log("\n=== Matching all videos to transcript lines ===\n");

  // Clear existing timestamps
  db.prepare("DELETE FROM line_timestamps").run();
  console.log("  Cleared existing timestamps\n");

  // Get all videos with captions
  const videos = db
    .prepare(
      `SELECT yv.id, yv.video_id, yv.video_title, yv.episode_id, yv.video_type,
              e.season, e.episode
       FROM youtube_videos yv
       LEFT JOIN episodes e ON e.id = yv.episode_id
       WHERE EXISTS (SELECT 1 FROM youtube_captions yc WHERE yc.youtube_video_id = yv.id)
       ORDER BY yv.video_type, yv.id`
    )
    .all() as {
    id: number;
    video_id: string;
    video_title: string;
    episode_id: number | null;
    video_type: string;
    season: number | null;
    episode: number | null;
  }[];

  console.log(`${videos.length} videos with captions to match\n`);

  let totalMatched = 0;

  for (const video of videos) {
    const label = video.season
      ? `S${String(video.season).padStart(2, "0")}E${String(video.episode).padStart(2, "0")}`
      : "clip";

    const captions = db
      .prepare(
        "SELECT text, start_seconds as startSeconds, duration_seconds as durationSeconds FROM youtube_captions WHERE youtube_video_id = ? ORDER BY start_seconds"
      )
      .all(video.id) as CaptionEntry[];

    if (captions.length === 0) continue;

    if (video.video_type === "episode" && video.episode_id) {
      // Episode video: match against its specific episode
      const lines = db
        .prepare("SELECT id, line, line_number FROM lines WHERE episode_id = ? ORDER BY line_number")
        .all(video.episode_id) as LineToMatch[];

      const matches = matchLinesToCaptions(lines, captions, video.id, true);
      if (matches.length > 0) {
        saveMatches(db, matches);
        totalMatched += matches.length;
        console.log(
          `  [${video.video_id}] ${label} "${video.video_title?.slice(0, 50)}": ${matches.length} matches`
        );
      }
    } else {
      // Clip video: find which episodes it matches and match against each
      const matchingEpisodes = findMatchingEpisodes(db, captions);
      let videoMatches = 0;

      for (const ep of matchingEpisodes.slice(0, 5)) {
        const lines = db
          .prepare("SELECT id, line, line_number FROM lines WHERE episode_id = ? ORDER BY line_number")
          .all(ep.episodeId) as LineToMatch[];

        const matches = matchLinesToCaptions(lines, captions, video.id, false);
        if (matches.length > 0) {
          saveMatches(db, matches);
          videoMatches += matches.length;
        }
      }

      if (videoMatches > 0) {
        totalMatched += videoMatches;
        console.log(
          `  [${video.video_id}] clip "${video.video_title?.slice(0, 50)}": ${videoMatches} matches across ${matchingEpisodes.length} episodes`
        );
      }
    }
  }

  console.log(`\nTotal: ${totalMatched} line-video matches`);
}

// ─── Command: match-clips (only re-match clip videos, preserve episode matches) ───

async function matchClipsOnly(db: Database.Database) {
  console.log("\n=== Matching clip videos to transcript lines ===\n");

  const clips = db
    .prepare(
      `SELECT yv.id, yv.video_id, yv.video_title
       FROM youtube_videos yv
       WHERE yv.video_type = 'clip'
       AND EXISTS (SELECT 1 FROM youtube_captions yc WHERE yc.youtube_video_id = yv.id)
       ORDER BY yv.id`
    )
    .all() as { id: number; video_id: string; video_title: string }[];

  console.log(`${clips.length} clip videos to match\n`);

  // Clear only clip timestamps
  for (const clip of clips) {
    db.prepare("DELETE FROM line_timestamps WHERE youtube_video_id = ?").run(clip.id);
  }

  let totalMatched = 0;

  for (const clip of clips) {
    const captions = db
      .prepare(
        "SELECT text, start_seconds as startSeconds, duration_seconds as durationSeconds FROM youtube_captions WHERE youtube_video_id = ? ORDER BY start_seconds"
      )
      .all(clip.id) as CaptionEntry[];

    if (captions.length === 0) continue;

    const matchingEpisodes = findMatchingEpisodes(db, captions);
    let clipMatches = 0;

    for (const ep of matchingEpisodes.slice(0, 5)) {
      const lines = db
        .prepare("SELECT id, line, line_number FROM lines WHERE episode_id = ? ORDER BY line_number")
        .all(ep.episodeId) as LineToMatch[];

      const matches = matchLinesToCaptions(lines, captions, clip.id, false);
      if (matches.length > 0) {
        saveMatches(db, matches);
        clipMatches += matches.length;
      }
    }

    if (clipMatches > 0) {
      totalMatched += clipMatches;
      console.log(
        `  [${clip.video_id}] "${clip.video_title?.slice(0, 55)}": ${clipMatches} matches`
      );
    }
  }

  console.log(`\nTotal clip matches: ${totalMatched}`);
}

// ─── Command: clean ───

async function cleanVideos(db: Database.Database) {
  console.log("\n=== Cleaning reaction/commentary videos ===\n");

  const videos = db
    .prepare(
      `SELECT yv.id, yv.video_id, yv.video_title, yv.channel_name, yv.episode_id,
              e.season, e.episode
       FROM youtube_videos yv
       LEFT JOIN episodes e ON e.id = yv.episode_id
       ORDER BY yv.id`
    )
    .all() as any[];

  let removed = 0;
  for (const v of videos) {
    if (isReactionVideo(v.video_title || "", v.channel_name || "")) {
      const label = v.season
        ? `S${String(v.season).padStart(2, "0")}E${String(v.episode).padStart(2, "0")}`
        : "clip";
      console.log(`  Removing [${v.video_id}] ${label}: "${(v.video_title || "").slice(0, 60)}"`);

      db.prepare("DELETE FROM line_timestamps WHERE youtube_video_id = ?").run(v.id);
      db.prepare("DELETE FROM youtube_captions WHERE youtube_video_id = ?").run(v.id);
      db.prepare("DELETE FROM youtube_videos WHERE id = ?").run(v.id);
      removed++;
    }
  }

  console.log(`\nRemoved ${removed} reaction/commentary videos`);
}

// ─── Command: add-video ───

async function addVideo(db: Database.Database) {
  // npx tsx scripts/process-youtube.ts add-video <videoId> [season] [episode]
  const videoId = process.argv[3];
  const season = process.argv[4] ? parseInt(process.argv[4]) : null;
  const episode = process.argv[5] ? parseInt(process.argv[5]) : null;

  if (!videoId) {
    console.error("Usage: add-video <videoId> [season] [episode]");
    console.error("  If season/episode omitted, video is added as a clip and matched against all episodes.");
    process.exit(1);
  }

  // Check if already exists
  const existing = db
    .prepare("SELECT id FROM youtube_videos WHERE video_id = ?")
    .get(videoId) as { id: number } | undefined;

  if (existing) {
    console.log(`Video ${videoId} already in DB (id=${existing.id})`);
    return;
  }

  console.log(`Fetching captions for ${videoId}...`);
  const captions = await fetchCaptions(videoId);
  if (captions.length === 0) {
    console.error("No captions available for this video.");
    process.exit(1);
  }
  console.log(`  ${captions.length} caption entries`);

  let episodeId: number | null = null;
  let videoType: "episode" | "clip" = "clip";

  if (season && episode) {
    const ep = db
      .prepare("SELECT id FROM episodes WHERE season = ? AND episode = ?")
      .get(season, episode) as { id: number } | undefined;
    if (!ep) {
      console.error(`Episode S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")} not found`);
      process.exit(1);
    }
    episodeId = ep.id;
    videoType = "episode";
  }

  const dbVideoId = saveVideoWithCaptions(db, videoId, "", "manual", episodeId, videoType, captions);

  if (!dbVideoId) {
    console.error("Failed to save video");
    process.exit(1);
  }

  // Match against transcripts
  if (videoType === "episode" && episodeId) {
    const lines = db
      .prepare("SELECT id, line, line_number FROM lines WHERE episode_id = ? ORDER BY line_number")
      .all(episodeId) as LineToMatch[];

    const matches = matchLinesToCaptions(lines, captions, dbVideoId, true);
    saveMatches(db, matches);
    console.log(`  Matched ${matches.length}/${lines.length} lines`);
  } else {
    // Clip: find and match against relevant episodes
    const matchingEpisodes = findMatchingEpisodes(db, captions);
    let total = 0;

    for (const ep of matchingEpisodes.slice(0, 5)) {
      const lines = db
        .prepare("SELECT id, line, line_number FROM lines WHERE episode_id = ? ORDER BY line_number")
        .all(ep.episodeId) as LineToMatch[];

      const matches = matchLinesToCaptions(lines, captions, dbVideoId, false);
      if (matches.length > 0) {
        saveMatches(db, matches);
        total += matches.length;
        console.log(
          `  Matched ${matches.length} lines from S${String(ep.season).padStart(2, "0")}E${String(ep.episode).padStart(2, "0")}`
        );
      }
    }

    console.log(`  Total: ${total} line matches`);
  }
}

// ─── Command: stats ───

function showStats(db: Database.Database) {
  const videoCount = db.prepare("SELECT COUNT(*) as c FROM youtube_videos").get() as { c: number };
  const episodeVids = db.prepare("SELECT COUNT(*) as c FROM youtube_videos WHERE video_type = 'episode'").get() as { c: number };
  const clipVids = db.prepare("SELECT COUNT(*) as c FROM youtube_videos WHERE video_type = 'clip'").get() as { c: number };
  const captionCount = db.prepare("SELECT COUNT(*) as c FROM youtube_captions").get() as { c: number };
  const timestampCount = db.prepare("SELECT COUNT(*) as c FROM line_timestamps").get() as { c: number };
  const totalLines = db.prepare("SELECT COUNT(*) as c FROM lines").get() as { c: number };
  const linesWithVideo = db
    .prepare("SELECT COUNT(DISTINCT line_id) as c FROM line_timestamps")
    .get() as { c: number };
  const episodesWithTimestamps = db
    .prepare(
      `SELECT COUNT(DISTINCT e.id) as c
       FROM episodes e
       JOIN lines l ON l.episode_id = e.id
       JOIN line_timestamps lt ON lt.line_id = l.id`
    )
    .get() as { c: number };
  const avgConfidence = db
    .prepare("SELECT AVG(confidence) as c FROM line_timestamps")
    .get() as { c: number | null };

  // Count reactions still in DB
  const allVideos = db
    .prepare("SELECT video_title, channel_name FROM youtube_videos")
    .all() as { video_title: string; channel_name: string }[];
  let reactionVids = 0;
  for (const v of allVideos) {
    if (isReactionVideo(v.video_title || "", v.channel_name || "")) reactionVids++;
  }

  console.log("=== YouTube Integration Stats ===");
  console.log(`  Videos: ${videoCount.c} (${episodeVids.c} episode, ${clipVids.c} clips)`);
  if (reactionVids > 0) console.log(`  Likely reaction videos: ${reactionVids} (run 'clean' to remove)`);
  console.log(`  Caption entries: ${captionCount.c}`);
  console.log(
    `  Lines with video: ${linesWithVideo.c} / ${totalLines.c} (${((linesWithVideo.c / totalLines.c) * 100).toFixed(1)}%)`
  );
  console.log(`  Total line-video links: ${timestampCount.c}`);
  console.log(`  Episodes covered: ${episodesWithTimestamps.c} / 236`);
  if (avgConfidence.c) {
    console.log(`  Average match confidence: ${avgConfidence.c.toFixed(3)}`);
  }
}

// ─── CLI ───

async function main() {
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");

  const command = process.argv[2] || "help";

  switch (command) {
    case "discover":
      await discoverVideos(db);
      break;
    case "discover-clips":
      await discoverClips(db);
      break;
    case "captions": {
      // Fetch captions for videos that don't have them yet
      console.log("\n=== Fetching missing captions ===\n");
      const videos = db
        .prepare(
          `SELECT yv.id, yv.video_id, yv.video_title
           FROM youtube_videos yv
           WHERE NOT EXISTS (SELECT 1 FROM youtube_captions yc WHERE yc.youtube_video_id = yv.id)
           ORDER BY yv.id`
        )
        .all() as { id: number; video_id: string; video_title: string }[];

      console.log(`${videos.length} videos need captions\n`);
      let fetched = 0;
      for (const video of videos) {
        const captions = await fetchCaptions(video.video_id);
        if (captions.length > 0) {
          const insert = db.prepare(
            "INSERT INTO youtube_captions (youtube_video_id, text, start_seconds, duration_seconds) VALUES (?, ?, ?, ?)"
          );
          db.transaction(() => {
            for (const cap of captions) {
              insert.run(video.id, cap.text, cap.startSeconds, cap.durationSeconds);
            }
          })();
          console.log(`  [${video.video_id}]: ${captions.length} captions`);
          fetched++;
        } else {
          console.log(`  [${video.video_id}]: No captions`);
        }
        await sleep(1500);
      }
      console.log(`\nFetched captions for ${fetched}/${videos.length} videos`);
      break;
    }
    case "match":
      await matchAllVideos(db);
      break;
    case "match-clips":
      await matchClipsOnly(db);
      break;
    case "clean":
      await cleanVideos(db);
      break;
    case "add-video":
      await addVideo(db);
      break;
    case "stats":
      showStats(db);
      break;
    default:
      console.log(`Friends YouTube Processor

Commands:
  discover        Search YouTube for full episode videos (uses API quota)
  discover-clips  Search YouTube for clip/scene videos (uses API quota)
  captions        Fetch captions for videos that don't have them yet
  match           Re-match ALL videos against transcripts (clears existing)
  match-clips     Re-match only clip videos (preserves episode matches)
  clean           Remove reaction/commentary videos
  add-video <id> [season] [episode]
                  Add a specific YouTube video by ID
                  Omit season/episode to auto-detect as clip
  stats           Show current stats

Typical workflow:
  1. discover            # Find full episode videos
  2. discover-clips      # Find clip/scene videos
  3. match               # Generate all line timestamps
  4. stats               # Check coverage

Add individual videos:
  add-video dQw4w9WgXcQ           # Auto-detect which episode lines match
  add-video dQw4w9WgXcQ 3 1       # Associate with S03E01
`);
  }

  db.close();
}

main().catch(console.error);
