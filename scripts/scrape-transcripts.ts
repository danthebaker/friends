import * as cheerio from "cheerio";
import { writeFileSync, mkdirSync, existsSync } from "fs";
import { join } from "path";

const BASE_URL = "https://www.livesinabox.com/friends";
const INDEX_URL = `${BASE_URL}/scripts.shtml`;
const RAW_DIR = join(__dirname, "..", "data", "raw");

interface EpisodeLink {
  season: number;
  episode: number;
  title: string;
  url: string;
  filename: string;
}

async function fetchPage(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
  return res.text();
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getEpisodeLinks(): Promise<EpisodeLink[]> {
  const html = await fetchPage(INDEX_URL);
  const $ = cheerio.load(html);
  const links: EpisodeLink[] = [];

  // Find all links to episode scripts
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href") || "";
    const text = $(el).text().trim();

    // Match episode links - they contain season directories or episode numbers
    // Patterns: season1/101pilot.htm, season2/201ross.htm, 1001.shtml, etc.
    const seasonDirMatch = href.match(
      /season(\d+)\/(\d{3,4})[^/]*\.(htm|html|shtml)$/i
    );
    const season10Match = href.match(/^(\d{4})\.(shtml|htm)$/i);

    if (seasonDirMatch) {
      const season = parseInt(seasonDirMatch[1]);
      const epCode = seasonDirMatch[2];
      const episode = parseInt(epCode.slice(-2));
      const fullUrl = `${BASE_URL}/${href}`;

      links.push({
        season,
        episode,
        title: text,
        url: fullUrl,
        filename: `s${String(season).padStart(2, "0")}e${String(episode).padStart(2, "0")}.html`,
      });
    } else if (season10Match) {
      const epCode = season10Match[1];
      const episode = parseInt(epCode.slice(-2));
      const fullUrl = `${BASE_URL}/${href}`;

      links.push({
        season: 10,
        episode,
        title: text,
        url: fullUrl,
        filename: `s10e${String(episode).padStart(2, "0")}.html`,
      });
    }
  });

  // Deduplicate by season+episode, keeping first occurrence
  const seen = new Set<string>();
  return links.filter((link) => {
    const key = `${link.season}-${link.episode}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function main() {
  mkdirSync(RAW_DIR, { recursive: true });

  console.log("Fetching episode index...");
  const episodes = await getEpisodeLinks();
  console.log(`Found ${episodes.length} episodes`);

  // Save manifest
  writeFileSync(
    join(RAW_DIR, "..", "manifest.json"),
    JSON.stringify(episodes, null, 2)
  );

  let downloaded = 0;
  let skipped = 0;

  for (const ep of episodes) {
    const filepath = join(RAW_DIR, ep.filename);

    if (existsSync(filepath)) {
      skipped++;
      continue;
    }

    try {
      console.log(
        `Downloading S${String(ep.season).padStart(2, "0")}E${String(ep.episode).padStart(2, "0")}: ${ep.title}`
      );
      const html = await fetchPage(ep.url);
      writeFileSync(filepath, html);
      downloaded++;
      await sleep(500); // Be polite
    } catch (err) {
      console.error(`Failed to download ${ep.url}:`, err);
    }
  }

  console.log(
    `Done! Downloaded: ${downloaded}, Skipped (already exists): ${skipped}`
  );
}

main().catch(console.error);
