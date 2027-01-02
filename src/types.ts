export type Category = "Movie" | "Song" | "Quote" | "Bible" | "Sports" | "General";

export type CategoryFilter = "All" | Category;

export type Difficulty = "Easy" | "Medium" | "Hard";

export interface Phrase {
  id: string;
  category: string;
  initials: string;
  answer?: string;
  difficulty?: Difficulty;
  type?: "regular" | "creative";
  scenario?: string;
}

export interface RoomSettings {
  rounds: number;
  category: string;
  sound: boolean;
}

export interface Player {
  name: string;
  isHost: boolean;
  joinedAt?: number | object;
}

export interface Answer {
  text: string;
  isCorrect: boolean;
  name: string;
  submittedAt: number;
  noAnswer?: boolean;
}

export type GamePhase = "lobby" | "solve" | "vote" | "results" | "final";

export interface RankedAnswer {
  id: string;
  count: number;
  place: number;
  points: number;
}

export interface RoundHistoryEntry {
  round: number;
  creative?: boolean;
  answers: Record<string, Answer>;
  votes: Record<string, string>;
  ranked: RankedAnswer[];
  correct: string[];
}

export interface FinalBonus {
  votes: string[];
  correct: string[];
}

export interface FinalPlayerStats {
  votes: number;
  correct: number;
}

export interface GameState {
  gameId?: string;
  phase: GamePhase;
  round: number;
  rounds?: number;
  order?: string[];
  roster?: Record<string, Player>;
  scores?: Record<string, number>;
  baseScores?: Record<string, number>;
  answers?: Record<string, Answer> | null;
  votes?: Record<string, string> | null;
  voteOrder?: string[] | null;
  deadline?: number;
  voteDeadline?: number | null;
  solveDuration?: number;
  roundHistory?: RoundHistoryEntry[];
  lastRanked?: RankedAnswer[] | null;
  lastAnswers?: Record<string, Answer> | null;
  lastCorrect?: string[] | null;
  finalBonus?: FinalBonus;
  finalStats?: Record<string, FinalPlayerStats>;
  finaleStartedAt?: number;
}

export type SoundKind = "win" | "tick" | "vote" | "submit";

export type ScreenId = "join" | "rules" | "lobby" | "game" | "final";
