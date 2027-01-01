import { chooseDeck } from "../phrases";
import type { Answer, GameState, Phrase, Player, RoomSettings, RoundHistoryEntry } from "../types";
import { cleanName, norm } from "../utils";

export const SOLVE_DURATION_MS = 30_000;
export const VOTE_DURATION_MS = 15_000;
export const DEFAULT_ROUNDS = 7;

export interface GameEngineOptions {
  rng?: () => number;
  now?: () => number;
}

export interface RoundScoringResult {
  scores: Record<string, number>;
  ranked: [string, number][];
  correctIds: string[];
  multiplier: number;
  historyEntry: RoundHistoryEntry;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  score: number;
}

export interface PlayerStats {
  name: string;
  votes: number;
  correct: number;
  wrong: number;
}

export interface Award {
  label: string;
  winnerName: string;
  value: number;
}

export class GameEngine {
  private readonly rng: () => number;
  private readonly now: () => number;

  constructor(options: GameEngineOptions = {}) {
    this.rng = options.rng ?? Math.random;
    this.now = options.now ?? Date.now;
  }

  sanitizeName(raw: string): string {
    return cleanName(raw);
  }

  generateRoomCode(): string {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    return Array.from({ length: 5 }, () => chars[Math.floor(this.rng() * chars.length)]).join("");
  }

  validateRoomCode(raw: string): string | null {
    const code = (raw || "").trim().toUpperCase();
    return /^[A-HJ-NP-Z2-9]{5}$/.test(code) ? code : null;
  }

  shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  chooseDeck(settings: Pick<RoomSettings, "category">, customPhrases: Phrase[]): Phrase[] {
    return chooseDeck(settings, customPhrases);
  }

  createCustomPhrase(answer: string, initials: string, category = "General"): Phrase | null {
    const trimmedAnswer = answer.trim();
    const trimmedInitials = initials.trim();
    if (!trimmedAnswer || !trimmedInitials) return null;

    return {
      id: `c${this.now()}`,
      category: category || "General",
      answer: trimmedAnswer.slice(0, 120),
      initials: trimmedInitials.slice(0, 100),
    };
  }

  buildPhraseMap(deck: Phrase[]): Record<string, Phrase> {
    const map: Record<string, Phrase> = {};
    deck.forEach((phrase) => {
      map[phrase.id] = phrase;
    });
    return map;
  }

  createInitialGameState(
    settings: RoomSettings,
    deck: Phrase[],
    playerIds: string[],
    includeUsed = true,
  ): { order: string[]; phraseMap: Record<string, Phrase>; state: GameState } {
    const order = this.shuffle(deck)
      .slice(0, settings.rounds)
      .map((p) => p.id);
    const phraseMap = this.buildPhraseMap(deck);
    const scores: Record<string, number> = {};
    playerIds.forEach((id) => {
      scores[id] = 0;
    });

    const state: GameState = {
      phase: "solve",
      round: 1,
      rounds: settings.rounds,
      order,
      ...(includeUsed ? { used: [] } : {}),
      scores,
      answers: {},
      votes: {},
      deadline: this.now() + SOLVE_DURATION_MS,
      doubleRound: Math.ceil(this.rng() * settings.rounds),
    };

    return { order, phraseMap, state };
  }

  getCurrentPhrase(state: GameState, phraseMap: Record<string, Phrase>): Phrase | null {
    const id = state.order?.[state.round - 1];
    return id ? phraseMap[id] || null : null;
  }

  isCorrectAnswer(guess: string, phrase: Phrase): boolean {
    return !!guess && norm(guess) === norm(phrase.answer);
  }

  buildAnswer(text: string, playerName: string, phrase: Phrase, auto = false): Answer {
    const trimmed = text.trim().slice(0, 120);
    return {
      text: trimmed || (auto ? "(time ran out)" : ""),
      isCorrect: this.isCorrectAnswer(trimmed, phrase),
      name: playerName,
      submittedAt: this.now(),
    };
  }

  buildMissingAnswer(playerName: string): Answer {
    return {
      text: "(no answer)",
      isCorrect: false,
      name: playerName || "Player",
      submittedAt: this.now(),
    };
  }

  allPlayersActed(playerIds: string[], record: Record<string, unknown>): boolean {
    return playerIds.length > 0 && playerIds.every((id) => Boolean(record[id]));
  }

  shouldStartVoting(answers: Record<string, Answer>): boolean {
    const wrongCount = Object.values(answers).filter((a) => !a.isCorrect).length;
    return wrongCount >= 2;
  }

  createVoteState(current: GameState): GameState {
    return {
      ...current,
      phase: "vote",
      voteDeadline: this.now() + VOTE_DURATION_MS,
      votes: {},
    };
  }

  isValidVote(state: GameState, voterId: string, targetId: string): boolean {
    if (state.phase !== "vote") return false;
    if (state.votes?.[voterId]) return false;
    if (targetId === voterId) return false;
    if (state.answers?.[targetId]?.isCorrect) return false;
    return true;
  }

  computeRoundScoring(state: GameState, players: Record<string, Player>): RoundScoringResult {
    const answers = state.answers || {};
    const votes = state.votes || {};
    const scores: Record<string, number> = { ...(state.scores || {}) };
    Object.keys(players).forEach((id) => {
      scores[id] = scores[id] || 0;
    });

    const correctEntries = Object.entries(answers)
      .filter(([, a]) => a.isCorrect)
      .sort((a, b) => a[1].submittedAt - b[1].submittedAt);
    const multiplier = state.round === state.doubleRound ? 2 : 1;

    correctEntries.forEach(([id], i) => {
      scores[id] += (100 + (i === 0 ? 50 : i === 1 ? 25 : 0)) * multiplier;
    });

    const counts: Record<string, number> = {};
    Object.values(votes).forEach((target) => {
      if (target !== "skip") counts[target] = (counts[target] || 0) + 1;
    });

    const ranked: [string, number][] = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    ranked.forEach(([id], i) => {
      if (i < 3) scores[id] += [50, 25, 10][i] * multiplier;
    });

    const correctIds = correctEntries.map(([id]) => id);
    const historyEntry: RoundHistoryEntry = {
      round: state.round,
      answers,
      votes,
      ranked,
      correct: correctIds,
    };

    return { scores, ranked, correctIds, multiplier, historyEntry };
  }

  applyRoundResults(current: GameState, players: Record<string, Player>): GameState {
    const { scores, ranked, correctIds, multiplier, historyEntry } = this.computeRoundScoring(current, players);
    return {
      ...current,
      phase: "results",
      scores,
      roundHistory: [...(current.roundHistory || []), historyEntry],
      lastRanked: ranked,
      lastAnswers: historyEntry.answers,
      lastCorrect: correctIds,
      lastMultiplier: multiplier,
    };
  }

  createNextRoundPatch(state: GameState): Partial<GameState> {
    if (state.round >= (state.rounds || DEFAULT_ROUNDS)) {
      return { phase: "final" };
    }
    return {
      phase: "solve",
      round: state.round + 1,
      answers: {},
      votes: {},
      deadline: this.now() + SOLVE_DURATION_MS,
      lastRanked: null,
      lastAnswers: null,
      lastCorrect: null,
    };
  }

  computeLeaderboard(scores: Record<string, number>, players: Record<string, Player>): LeaderboardEntry[] {
    return Object.entries(scores)
      .map(([id, score]) => ({
        id,
        name: players[id]?.name || "Player",
        score,
      }))
      .sort((a, b) => b.score - a.score);
  }

  computeAwards(entries: LeaderboardEntry[], history: RoundHistoryEntry[]): Award[] {
    const stats: Record<string, PlayerStats> = {};
    entries.forEach((p) => {
      stats[p.id] = { name: p.name, votes: 0, correct: 0, wrong: 0 };
    });

    history.forEach((round) => {
      Object.values(round.votes || {}).forEach((target) => {
        if (target !== "skip" && stats[target]) stats[target].votes++;
      });
      Object.entries(round.answers || {}).forEach(([id, a]) => {
        if (stats[id]) {
          if (a.isCorrect) stats[id].correct++;
          else stats[id].wrong++;
        }
      });
    });

    const awardDefs: [string, (s: PlayerStats) => number][] = [
      ["Crowd Favorite", (s) => s.votes],
      ["Fastest Thinker", (s) => s.correct],
      ["Most Creative Wrong Answers", (s) => s.wrong],
    ];

    const awards: Award[] = [];
    awardDefs.forEach(([label, metric]) => {
      const winner = Object.values(stats).sort((a, b) => metric(b) - metric(a))[0];
      if (winner && metric(winner) > 0) {
        awards.push({ label, winnerName: winner.name, value: metric(winner) });
      }
    });
    return awards;
  }

  getRemainingSeconds(deadline: number | undefined): number {
    return Math.max(0, Math.ceil(((deadline || this.now()) - this.now()) / 1000));
  }
}
