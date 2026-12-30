export type Category = "Movie" | "Song" | "Quote" | "Bible" | "Sports" | "General";

export type CategoryFilter = "All" | Category;

export interface Phrase {
  id: string;
  category: string;
  initials: string;
  answer: string;
}

export interface RoomSettings {
  rounds: number;
  category: string;
  sound: boolean;
}

export interface Player {
  name: string;
  isHost: boolean;
  joinedAt: number | object;
}

export interface Answer {
  text: string;
  isCorrect: boolean;
  name: string;
  submittedAt: number;
}

export type GamePhase = "lobby" | "solve" | "vote" | "results" | "final";

export interface RoundHistoryEntry {
  round: number;
  answers: Record<string, Answer>;
  votes: Record<string, string>;
  ranked: [string, number][];
  correct: string[];
}

export interface GameState {
  phase: GamePhase;
  round: number;
  rounds?: number;
  order?: string[];
  used?: string[];
  scores?: Record<string, number>;
  answers?: Record<string, Answer>;
  votes?: Record<string, string>;
  deadline?: number;
  voteDeadline?: number;
  doubleRound?: number;
  roundHistory?: RoundHistoryEntry[];
  lastRanked?: [string, number][] | null;
  lastAnswers?: Record<string, Answer> | null;
  lastCorrect?: string[] | null;
  lastMultiplier?: number;
}

export type SoundKind = "win" | "tick" | "vote" | "submit";

export type ScreenId = "join" | "lobby" | "game" | "final";
