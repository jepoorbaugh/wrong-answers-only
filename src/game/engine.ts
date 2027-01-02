import { buildCreativePhrases, chooseDeck } from "../phrases";
import type {
  Answer,
  FinalBonus,
  FinalPlayerStats,
  GameState,
  Phrase,
  Player,
  RankedAnswer,
  RoomSettings,
  RoundHistoryEntry,
} from "../types";
import { cleanName, getDifficulty, makeInitials, norm, ordinal, uniqueId, words } from "../utils";

export const GAME_VERSION = 6;
export const SOLVE_DURATION_SECONDS = 40;
export const VOTE_DURATION_SECONDS = 15;
export const SOLVE_DURATION_MS = SOLVE_DURATION_SECONDS * 1000;
export const VOTE_DURATION_MS = VOTE_DURATION_SECONDS * 1000;
export const DEFAULT_ROUNDS = 7;

export const CORRECT_POINTS = 100;
export const CREATIVE_POINTS: readonly number[] = [100, 50, 25];
export const VOTE_BONUS = 100;
export const CORRECT_BONUS = 75;

export interface GameEngineOptions {
  rng?: () => number;
  now?: () => number;
}

export interface StandingEntry {
  id: string;
  name: string;
  score: number;
  rank: number;
  bonus: number;
}

export interface FinaleStep {
  stage: string;
  title: string;
  icon: string;
  name: string;
  points: string;
  detail: string;
  ms: number;
  champion?: boolean;
}

export interface RevealPosition {
  steps: FinaleStep[];
  index: number;
  step: FinaleStep | null;
  start: number;
  progress: number;
}

function asList<T>(value: T[] | Record<string, T> | null | undefined): T[] {
  if (!value) return [];
  return Array.isArray(value) ? value.filter((x) => x != null) : Object.values(value).filter((x) => x != null);
}

export function sameRound(a: GameState | null | undefined, b: GameState | null | undefined): boolean {
  return !!(a && b && a.gameId === b.gameId && a.round === b.round && a.phase === b.phase);
}

export class GameEngine {
  private readonly rng: () => number;
  private readonly nowFn: () => number;

  constructor(options: GameEngineOptions = {}) {
    this.rng = options.rng ?? Math.random;
    this.nowFn = options.now ?? Date.now;
  }

  now(): number {
    return this.nowFn();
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

  buildDeck(
    settings: Pick<RoomSettings, "rounds" | "category">,
    customPhrases: Phrase[],
    previousIds: string[] = [],
  ): Phrase[] {
    const creativeCount = settings.rounds >= 10 ? 4 : 2;
    const freshFirst = (pool: Phrase[]) => [
      ...this.shuffle(pool.filter((p) => !previousIds.includes(p.id))),
      ...this.shuffle(pool.filter((p) => previousIds.includes(p.id))),
    ];
    const normal = freshFirst(chooseDeck(settings, customPhrases)).slice(0, settings.rounds - creativeCount);
    const creative = freshFirst(buildCreativePhrases()).slice(0, creativeCount);
    return this.shuffle([...normal, ...creative]);
  }

  createCustomPhrase(answer: string, category = "General"): Phrase | null {
    const trimmedAnswer = answer.trim().slice(0, 120);
    if (!trimmedAnswer || !words(trimmedAnswer).length) return null;

    return {
      id: `c${uniqueId()}`,
      category: category || "General",
      answer: trimmedAnswer,
      initials: makeInitials(trimmedAnswer),
      difficulty: getDifficulty(trimmedAnswer),
      type: "regular",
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
    players: Record<string, Player>,
  ): { order: string[]; phraseMap: Record<string, Phrase>; state: GameState } {
    const order = deck.map((p) => p.id);
    const phraseMap = this.buildPhraseMap(deck);
    const scores: Record<string, number> = Object.fromEntries(Object.keys(players).map((id) => [id, 0]));

    const state: GameState = {
      gameId: uniqueId(),
      phase: "solve",
      round: 1,
      rounds: settings.rounds,
      order,
      roster: players,
      scores,
      deadline: this.nowFn() + SOLVE_DURATION_MS,
      solveDuration: SOLVE_DURATION_SECONDS,
    };

    return { order, phraseMap, state };
  }

  getCurrentPhrase(state: GameState | null | undefined, phraseMap: Record<string, Phrase>): Phrase | null {
    const id = state?.order?.[state.round - 1];
    return id ? phraseMap[id] || null : null;
  }

  isCorrectAnswer(guess: string, phrase: Phrase): boolean {
    if (phrase.type === "creative") return false;
    return !!guess && norm(guess) === norm(phrase.answer || "");
  }

  buildAnswer(text: string, playerName: string, phrase: Phrase): Answer {
    const trimmed = text.trim().slice(0, 120);
    return {
      text: trimmed,
      isCorrect: this.isCorrectAnswer(trimmed, phrase),
      name: playerName,
      submittedAt: this.nowFn(),
    };
  }

  eligibleAnswer(phrase: Phrase, answer: Answer | null | undefined): boolean {
    if (!answer || typeof answer.text !== "string") return false;
    const trimmed = answer.text.trim();
    if (!trimmed || answer.noAnswer) return false;
    if (["(no answer)", "(time ran out)"].includes(trimmed.toLowerCase())) return false;
    return phrase.type === "creative" || norm(trimmed) !== norm(phrase.answer || "");
  }

  voteTargets(state: GameState, phrase: Phrase): [string, Answer][] {
    return Object.entries(state.answers || {}).filter(([, a]) => this.eligibleAnswer(phrase, a));
  }

  votersWhoCanVote(state: GameState, phrase: Phrase, connected: Record<string, Player>): string[] {
    const targets = this.voteTargets(state, phrase).map(([id]) => id);
    return Object.keys(state.roster || {}).filter((id) => connected[id] && targets.some((t) => t !== id));
  }

  eligibleVotes(state: GameState, phrase: Phrase): Record<string, string> {
    const eligible = this.voteTargets(state, phrase).map(([id]) => id);
    const roster = state.roster || {};
    return Object.fromEntries(
      Object.entries(state.votes || {}).filter(
        ([voter, target]) => voter !== target && eligible.includes(target) && Object.hasOwn(roster, voter),
      ),
    );
  }

  createVoteState(current: GameState, phrase: Phrase): GameState {
    const targets = this.voteTargets(current, phrase);
    return {
      ...current,
      phase: "vote",
      voteDeadline: this.nowFn() + VOTE_DURATION_MS,
      voteOrder: this.shuffle(targets.map(([id]) => id)),
      votes: null,
    };
  }

  computeRound(state: GameState, phrase: Phrase): GameState {
    const answers = state.answers || {};
    const votes = this.eligibleVotes(state, phrase);
    const scores: Record<string, number> = { ...(state.scores || {}) };
    const roster = state.roster || {};
    const correct: string[] = [];

    for (const id of Object.keys(roster)) {
      scores[id] = Number(scores[id]) || 0;
    }

    if (phrase.type !== "creative") {
      for (const [id, answer] of Object.entries(answers)) {
        if (Object.hasOwn(roster, id) && answer.text && norm(answer.text) === norm(phrase.answer || "")) {
          correct.push(id);
          scores[id] = (scores[id] || 0) + CORRECT_POINTS;
        }
      }
    }

    const counts: Record<string, number> = {};
    for (const id of Object.values(votes)) {
      counts[id] = (counts[id] || 0) + 1;
    }

    const ranked: RankedAnswer[] = Object.entries(counts)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([id, count], _, arr) => {
        const place = arr.findIndex((x) => x[1] === count) + 1;
        const points = CREATIVE_POINTS[place - 1] || 0;
        scores[id] = (scores[id] || 0) + points;
        return { id, count, place, points };
      });

    const historyEntry: RoundHistoryEntry = {
      round: state.round,
      creative: phrase.type === "creative",
      answers,
      votes,
      ranked,
      correct,
    };

    return {
      ...state,
      phase: "results",
      scores,
      roundHistory: [...asList(state.roundHistory), historyEntry],
      lastRanked: ranked,
      lastAnswers: answers,
      lastCorrect: correct,
    };
  }

  computeFinal(state: GameState, startedAt: number): GameState {
    const scores: Record<string, number> = { ...(state.scores || {}) };
    const baseScores: Record<string, number> = { ...scores };
    const stats: Record<string, FinalPlayerStats> = {};
    const roster = state.roster || {};

    Object.keys(roster).forEach((id) => {
      stats[id] = { votes: 0, correct: 0 };
    });

    for (const round of asList(state.roundHistory)) {
      for (const target of Object.values(round.votes || {})) {
        if (stats[target]) stats[target].votes++;
      }
      for (const id of asList(round.correct)) {
        if (stats[id]) stats[id].correct++;
      }
    }

    const finalBonus: FinalBonus = { votes: [], correct: [] };
    const bonusDefs: [keyof FinalPlayerStats, number][] = [
      ["votes", VOTE_BONUS],
      ["correct", CORRECT_BONUS],
    ];

    for (const [key, bonus] of bonusDefs) {
      const max = Math.max(0, ...Object.values(stats).map((x) => x[key]));
      if (max > 0) {
        for (const [id, x] of Object.entries(stats)) {
          if (x[key] === max) {
            scores[id] = (Number(scores[id]) || 0) + bonus;
            finalBonus[key].push(id);
          }
        }
      }
    }

    return {
      ...state,
      phase: "final",
      scores,
      baseScores,
      finalBonus,
      finalStats: stats,
      finaleStartedAt: startedAt,
    };
  }

  createNextRoundState(current: GameState): GameState {
    if (current.round >= (current.rounds || DEFAULT_ROUNDS)) {
      return this.computeFinal(current, this.nowFn());
    }
    return {
      ...current,
      phase: "solve",
      round: current.round + 1,
      answers: null,
      votes: null,
      voteOrder: null,
      voteDeadline: null,
      deadline: this.nowFn() + SOLVE_DURATION_MS,
      solveDuration: SOLVE_DURATION_SECONDS,
      lastAnswers: null,
      lastCorrect: null,
      lastRanked: null,
    };
  }

  standings(state: GameState): StandingEntry[] {
    const entries = Object.entries(state.scores || {})
      .map(([id, score]) => ({
        id,
        name: state.roster?.[id]?.name || "Player",
        score: Number(score) || 0,
      }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

    return entries.map((entry) => ({
      ...entry,
      rank: entries.findIndex((e) => e.score === entry.score) + 1,
      bonus: entry.score - (Number(state.baseScores?.[entry.id]) || 0),
    }));
  }

  finaleSteps(state: GameState): FinaleStep[] {
    const entries = this.standings(state);
    const out: FinaleStep[] = [];
    const names = (ids: string[]) => ids.map((id) => state.roster?.[id]?.name || "Player").join(" & ");

    const awardDefs: [keyof FinalBonus, string, string, number, string][] = [
      ["votes", "Crowd favorite", "🎭", VOTE_BONUS, "votes"],
      ["correct", "Most correct answers", "🎯", CORRECT_BONUS, "correct answers"],
    ];

    for (const [key, title, icon, points, countName] of awardDefs) {
      const ids = asList(state.finalBonus?.[key]);
      out.push({
        stage: "Bonus awards",
        title,
        icon,
        name: ids.length ? names(ids) : "No award",
        points: ids.length ? `+${points} points${ids.length > 1 ? " each" : ""}` : "",
        detail: ids.length ? `${state.finalStats?.[ids[0]]?.[key] || 0} ${countName}` : "Nobody qualified this game",
        ms: 3200,
      });
    }

    const ranks = [...new Set(entries.map((e) => e.rank))].reverse();
    for (const rank of ranks) {
      const group = entries.filter((e) => e.rank === rank);
      const champion = rank === 1;
      out.push({
        stage: champion ? "The winner reveal" : "Final standings",
        title: champion
          ? group.length > 1
            ? "Co-champions!"
            : "Champion!"
          : `${group.length > 1 ? "Tied for " : ""}${ordinal(rank)} place`,
        icon: champion ? "🏆" : rank === 2 ? "🥈" : rank === 3 ? "🥉" : "🎉",
        name: group.map((e) => e.name).join(" & "),
        points: `${group[0].score} points${group.length > 1 ? " each" : ""}`,
        detail: champion ? "Wrong Answers Only" : "Score includes earned bonuses",
        ms: champion ? 5000 : 2000,
        champion,
      });
    }

    return out;
  }

  revealPosition(state: GameState, now: number): RevealPosition {
    const steps = this.finaleSteps(state);
    const elapsed = Math.max(0, now - (state.finaleStartedAt || now));
    let start = 0;

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      if (elapsed < start + step.ms) {
        return { steps, index: i, step, start, progress: (elapsed - start) / step.ms };
      }
      start += step.ms;
    }

    return { steps, index: steps.length, step: null, start, progress: 1 };
  }

  getRemainingSeconds(deadline: number | null | undefined): number {
    return Math.max(0, Math.ceil(((deadline || this.nowFn()) - this.nowFn()) / 1000));
  }
}
