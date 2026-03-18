export interface Episode {
  id: number;
  season: number;
  episode: number;
  title: string;
  source_url: string;
  youtube_url: string | null;
}

export interface DialogueLine {
  id: number;
  episode_id: number;
  character: string;
  line: string;
  scene_context: string;
  line_number: number;
}

export interface SearchResult {
  lineId: number;
  character: string;
  line: string;
  sceneContext: string;
  lineNumber: number;
  season: number;
  episode: number;
  title: string;
  youtubeUrl: string | null;
  youtubeVideoId: string | null;
  youtubeTimestamp: number | null;
  youtubeConfidence: number | null;
  context: ContextLine[];
}

export interface ContextLine {
  character: string;
  line: string;
  lineNumber: number;
}

export interface SearchResponse {
  results: SearchResult[];
  query: string;
  character: string | null;
  totalResults: number;
  aiPowered: boolean;
}

export interface AnalyticsData {
  characterWordCounts: { character: string; wordCount: number }[];
  characterLineCounts: { character: string; lineCount: number }[];
  episodeWordCounts: {
    season: number;
    episode: number;
    title: string;
    character: string;
    wordCount: number;
  }[];
  wordFrequency: { word: string; count: number; character: string }[];
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
}
