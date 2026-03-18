export function buildYouTubeSearchUrl(
  season: number,
  episode: number,
  title: string,
  character?: string,
  line?: string
): string {
  let query = `Friends S${String(season).padStart(2, "0")}E${String(episode).padStart(2, "0")}`;

  if (character && line) {
    // Add a snippet of the dialogue for more specific results
    const snippet = line.slice(0, 60).replace(/[^\w\s]/g, "");
    query += ` ${character} ${snippet}`;
  } else {
    query += ` ${title}`;
  }

  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}
