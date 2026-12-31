import { describe, expect, it } from "vitest";
import { GameEngine, SOLVE_DURATION_MS, VOTE_DURATION_MS } from "./engine";
import type { Answer, GameState, Phrase, Player, RoundHistoryEntry } from "../types";
import { norm } from "../utils";

const samplePhrase: Phrase = {
  id: "p1",
  category: "Movie",
  initials: "I. B. B.",
  answer: "I'll be back",
};

const sampleDeck: Phrase[] = [
  samplePhrase,
  { id: "p2", category: "Song", initials: "L. it B.", answer: "Let it be" },
  { id: "p3", category: "Quote", initials: "I. H. a D.", answer: "I have a dream" },
];

const players: Record<string, Player> = {
  u1: { name: "Alice", isHost: true, joinedAt: 1 },
  u2: { name: "Bob", isHost: false, joinedAt: 2 },
  u3: { name: "Cara", isHost: false, joinedAt: 3 },
  u4: { name: "Dan", isHost: false, joinedAt: 4 },
};

describe("Engine", () => {
  it("`getRemainingSeconds` rounds up partial seconds and clamps to 0", () => {
    const engine = new GameEngine({ now: () => 1_000 });
    expect(engine.getRemainingSeconds(2_100)).toBe(2);
    expect(engine.getRemainingSeconds(1_000)).toBe(0);
    expect(engine.getRemainingSeconds(500)).toBe(0);
    expect(engine.getRemainingSeconds(undefined)).toBe(0);
    expect(engine.getRemainingSeconds(-100)).toBe(0);
  });

  describe("Room Codes", () => {
    it("generates valid room codes that do not contain I/O, and only have digits from 2-9", () => {
      const zeroEngine = new GameEngine({ rng: () => 0 });
      expect(zeroEngine.generateRoomCode()).toBe("AAAAA");

      const engine = new GameEngine();
      for (let i = 0; i < 25; i++) {
        const code = engine.generateRoomCode();
        expect(code).toMatch(/^[A-HJ-NP-Z2-9]{5}$/);
        expect(engine.validateRoomCode(code)).toBe(code);
      }
    });

    it("validates a valid room code, trimming whitespace and uppercasing", () => {
      const engine = new GameEngine();
      expect(engine.validateRoomCode("  ab29z ")).toBe("AB29Z");
      expect(engine.validateRoomCode("KLMNP")).toBe("KLMNP");
    });

    it("does not validate invalid room codes", () => {
      const engine = new GameEngine();
      expect(engine.validateRoomCode("")).toBeNull();
      expect(engine.validateRoomCode("ABCD")).toBeNull();
      expect(engine.validateRoomCode("ABCDEF")).toBeNull();
      expect(engine.validateRoomCode("AB0CD")).toBeNull();
      expect(engine.validateRoomCode("AB1CD")).toBeNull();
      expect(engine.validateRoomCode("AB!CD")).toBeNull();
      expect(engine.validateRoomCode("ABICD")).toBeNull();
      expect(engine.validateRoomCode("ABOCD")).toBeNull();
    });
  });

  describe("Names & Text Utils", () => {
    it("sanitizes player names by stripping invalid Firebase key chars, trimming, capping length, and falling back", () => {
      const engine = new GameEngine();
      expect(engine.sanitizeName("  Al.i#c$e/[]  ")).toBe("Alice");
      expect(engine.sanitizeName("A\u0000B\u001fC")).toBe("ABC");
      expect(engine.sanitizeName("12345678901234567890")).toBe("12345678901234");
      expect(engine.sanitizeName("   ")).toBe("Player");
      expect(engine.sanitizeName("...###")).toBe("Player");
    });

    it("normalizes case, accents, smart quotes, and punctuation", () => {
      expect(norm("Café — Don’t Stop!")).toBe("cafedontstop");
      expect(norm("  I‘ll be BACK?  ")).toBe("illbeback");
    });
    
  });

  describe("Phrases", () => {
    it("creates valid custom phrases, rejects blanks, trims, caps lengths, and defaults category", () => {
      const engine = new GameEngine({ now: () => 12345 });
      expect(engine.createCustomPhrase("   ", "I. B. B.")).toBeNull();
      expect(engine.createCustomPhrase("Hello world", "  ")).toBeNull();

      const custom = engine.createCustomPhrase("  " + "A".repeat(150), "  " + "I".repeat(120), "");
      expect(custom).toEqual({
        id: "c12345",
        category: "General",
        answer: "A".repeat(120),
        initials: "I".repeat(100),
      });
    });

    it("filters decks by category and merges custom phrases for All", () => {
      const engine = new GameEngine();
      const custom: Phrase = { id: "c1", category: "Movie", initials: "T. M.", answer: "The Matrix" };

      const all = engine.chooseDeck({ category: "All" }, [custom]);
      expect(all.some((p) => p.id === "c1")).toBe(true);
      expect(all.some((p) => p.category === "Song")).toBe(true);

      const movies = engine.chooseDeck({ category: "Movie" }, [custom]);
      expect(movies.every((p) => p.category === "Movie")).toBe(true);
      expect(movies.some((p) => p.id === "c1")).toBe(true);
    });

    it("builds a phrase map indexed by id and gets the current phrase safely", () => {
      const engine = new GameEngine();
      const map = engine.buildPhraseMap(sampleDeck);
      expect(map.p2).toEqual(sampleDeck[1]);

      const state: GameState = { phase: "solve", round: 2, order: ["p1", "p2"] };
      expect(engine.getCurrentPhrase(state, map)).toEqual(sampleDeck[1]);
      expect(engine.getCurrentPhrase({ phase: "solve", round: 5, order: ["p1", "p2"] }, map)).toBeNull();
      expect(engine.getCurrentPhrase({ phase: "solve", round: 1 }, map)).toBeNull();
    });
  });

  describe("Game State", () => {
    it("creates initial game state with expected defaults", () => {
      const engine = new GameEngine({ rng: () => 0.5, now: () => 1_000 });
      const { order, phraseMap, state } = engine.createInitialGameState(
        { rounds: 2, category: "All", sound: true },
        sampleDeck,
        ["u1", "u2"],
        true,
      );

      expect(order).toHaveLength(2);
      expect(Object.keys(phraseMap)).toEqual(["p1", "p2", "p3"]);
      expect(state.phase).toBe("solve");
      expect(state.round).toBe(1);
      expect(state.rounds).toBe(2);
      expect(state.order).toEqual(order);
      expect(state.used).toEqual([]);
      expect(state.scores).toEqual({ u1: 0, u2: 0 });
      expect(state.answers).toEqual({});
      expect(state.votes).toEqual({});
      expect(state.deadline).toBe(1_000 + SOLVE_DURATION_MS);
      expect(state.doubleRound).toBeGreaterThanOrEqual(1);
      expect(state.doubleRound).toBeLessThanOrEqual(2);

      const rematch = engine.createInitialGameState(
        { rounds: 2, category: "All", sound: true },
        sampleDeck,
        ["u1", "u2"],
        false,
      );
      expect(rematch.state.used).toBeUndefined();
    });

    it("checks whether all players acted", () => {
      const engine = new GameEngine();
      expect(engine.allPlayersActed([], {})).toBe(false);
      expect(engine.allPlayersActed(["u1", "u2"], { u1: {} })).toBe(false);
      expect(engine.allPlayersActed(["u1", "u2"], { u1: {}, u2: "skip" })).toBe(true);
    });

    it("starts voting only when at least 2 answers are wrong", () => {
      const engine = new GameEngine();
      const oneWrong: Record<string, Answer> = {
        u1: { text: "right", isCorrect: true, name: "Alice", submittedAt: 1 },
        u2: { text: "wrong", isCorrect: false, name: "Bob", submittedAt: 2 },
      };
      const twoWrong: Record<string, Answer> = {
        ...oneWrong,
        u3: { text: "also wrong", isCorrect: false, name: "Cara", submittedAt: 3 },
      };

      expect(engine.shouldStartVoting(oneWrong)).toBe(false);
      expect(engine.shouldStartVoting(twoWrong)).toBe(true);
    });

    it("creates vote state clearing previous votes and setting deadline", () => {
      const engine = new GameEngine({ now: () => 5_000 });
      const next = engine.createVoteState({ phase: "solve", round: 1, votes: { u1: "u2" } });
      expect(next.phase).toBe("vote");
      expect(next.votes).toEqual({});
      expect(next.voteDeadline).toBe(5_000 + VOTE_DURATION_MS);
    });

    it("creates next round patch or transitions to final on last round", () => {
      const engine = new GameEngine({ now: () => 9_000 });
      const next = engine.createNextRoundPatch({
        phase: "results",
        round: 1,
        rounds: 3,
        lastRanked: [["u2", 1]],
        lastAnswers: {},
        lastCorrect: ["u1"],
      });
      expect(next).toEqual({
        phase: "solve",
        round: 2,
        answers: {},
        votes: {},
        deadline: 9_000 + SOLVE_DURATION_MS,
        lastRanked: null,
        lastAnswers: null,
        lastCorrect: null,
      });

      expect(engine.createNextRoundPatch({ phase: "results", round: 3, rounds: 3 })).toEqual({ phase: "final" });
    });
  });

  describe("Answers", () => {
    it("checks correctness ignoring case, punctuation, and accents", () => {
      const engine = new GameEngine();
      expect(engine.isCorrectAnswer("ill be back!", samplePhrase)).toBe(true);
      expect(engine.isCorrectAnswer("I’ll be back", samplePhrase)).toBe(true);
      expect(engine.isCorrectAnswer("wrong guess", samplePhrase)).toBe(false);
      expect(engine.isCorrectAnswer("", samplePhrase)).toBe(false);
    });

    it("builds answers and missing answers properly", () => {
      const engine = new GameEngine({ now: () => 42 });
      expect(engine.buildAnswer("  I'll be back  ", "Alice", samplePhrase)).toEqual({
        text: "I'll be back",
        isCorrect: true,
        name: "Alice",
        submittedAt: 42,
      });
      expect(engine.buildAnswer("   ", "Bob", samplePhrase, true)).toEqual({
        text: "(time ran out)",
        isCorrect: false,
        name: "Bob",
        submittedAt: 42,
      });
      expect(engine.buildMissingAnswer("")).toEqual({
        text: "(no answer)",
        isCorrect: false,
        name: "Player",
        submittedAt: 42,
      });
    });
  });

  describe("Voting", () => {
    it("validates votes according to phase, self-vote, repeat vote, and correctness rules", () => {
      const engine = new GameEngine();
      const state: GameState = {
        phase: "vote",
        round: 1,
        answers: {
          u1: { text: "I'll be back", isCorrect: true, name: "Alice", submittedAt: 1 },
          u2: { text: "I baked beans", isCorrect: false, name: "Bob", submittedAt: 2 },
          u3: { text: "I buy boats", isCorrect: false, name: "Cara", submittedAt: 3 },
        },
        votes: { u4: "u2" },
      };

      expect(engine.isValidVote(state, "u2", "u3")).toBe(true);
      expect(engine.isValidVote({ ...state, phase: "solve" }, "u2", "u3")).toBe(false);
      expect(engine.isValidVote(state, "u4", "u3")).toBe(false);
      expect(engine.isValidVote(state, "u2", "u2")).toBe(false);
      expect(engine.isValidVote(state, "u2", "u1")).toBe(false);
    });
  });

  describe("Scoring & Results", () => {
    it("awards speed bonuses, top-3 vote bonuses, ignores skips, and doubles on doubleRound", () => {
      const engine = new GameEngine();
      const baseState: GameState = {
        phase: "vote",
        round: 2,
        doubleRound: 5,
        scores: { u1: 10 },
        answers: {
          u1: { text: "I'll be back", isCorrect: true, name: "Alice", submittedAt: 200 },
          u2: { text: "ill be back", isCorrect: true, name: "Bob", submittedAt: 100 },
          u3: { text: "Ice cream", isCorrect: false, name: "Cara", submittedAt: 150 },
          u4: { text: "Iguana bite", isCorrect: false, name: "Dan", submittedAt: 160 },
        },
        votes: {
          u1: "u3",
          u2: "u3",
          u3: "u4",
          u4: "skip",
        },
      };

      const normal = engine.computeRoundScoring(baseState, players);
      expect(normal.multiplier).toBe(1);
      expect(normal.correctIds).toEqual(["u2", "u1"]);
      expect(normal.ranked).toEqual([
        ["u3", 2],
        ["u4", 1],
      ]);
      expect(normal.scores).toEqual({
        u1: 10 + 125,
        u2: 150,
        u3: 50,
        u4: 25,
      });

      const doubled = engine.computeRoundScoring({ ...baseState, doubleRound: 2 }, players);
      expect(doubled.multiplier).toBe(2);
      expect(doubled.scores).toEqual({
        u1: 10 + 250,
        u2: 300,
        u3: 100,
        u4: 50,
      });
    });

    it("applies round results and appends to roundHistory", () => {
      const engine = new GameEngine();
      const next = engine.applyRoundResults(
        { phase: "solve", round: 1, scores: {}, answers: {}, votes: {} },
        players,
      );
      expect(next.phase).toBe("results");
      expect(next.roundHistory).toHaveLength(1);
      expect(next.lastCorrect).toEqual([]);
      expect(next.lastRanked).toEqual([]);
      expect(next.lastMultiplier).toBe(1);
      expect(next.scores).toEqual({ u1: 0, u2: 0, u3: 0, u4: 0 });
    });
  });

  describe("Leaderboard", () => {
    it("computes sorted leaderboard and awards, omitting zero-value awards", () => {
      const engine = new GameEngine();
      const leaderboard = engine.computeLeaderboard({ u1: 100, u2: 250, u9: 50 }, players);
      expect(leaderboard).toEqual([
        { id: "u2", name: "Bob", score: 250 },
        { id: "u1", name: "Alice", score: 100 },
        { id: "u9", name: "Player", score: 50 },
      ]);

      const history: RoundHistoryEntry[] = [
        {
          round: 1,
          answers: {
            u1: { text: "right", isCorrect: true, name: "Alice", submittedAt: 1 },
            u2: { text: "wrong", isCorrect: false, name: "Bob", submittedAt: 2 },
          },
          votes: { u1: "u2", u2: "skip" },
          ranked: [["u2", 1]],
          correct: ["u1"],
        },
      ];
      expect(engine.computeAwards(leaderboard, history)).toEqual([
        { label: "Crowd Favorite", winnerName: "Bob", value: 1 },
        { label: "Fastest Thinker", winnerName: "Alice", value: 1 },
        { label: "Most Creative Wrong Answers", winnerName: "Bob", value: 1 },
      ]);
      expect(engine.computeAwards(leaderboard, [])).toEqual([]);
    });
  });
});
