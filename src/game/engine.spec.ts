import { describe, expect, it } from "vitest";
import {
  CORRECT_BONUS,
  CORRECT_POINTS,
  GameEngine,
  SOLVE_DURATION_MS,
  SOLVE_DURATION_SECONDS,
  VOTE_BONUS,
  sameRound,
} from "./engine";
import type { GameState, Phrase, Player } from "../types";
import { norm } from "../utils";

const samplePhrase: Phrase = {
  id: "p1",
  category: "Movie",
  initials: "I. B. B.",
  answer: "I'll be back",
  difficulty: "Easy",
  type: "regular",
};

const creativePhrase: Phrase = {
  id: "creative0",
  category: "Creative",
  scenario: "Bad first date line",
  initials: "I H B",
  type: "creative",
};

const players: Record<string, Player> = {
  u1: { name: "Alice", isHost: true },
  u2: { name: "Bob", isHost: false },
  u3: { name: "Cara", isHost: false },
  u4: { name: "Dan", isHost: false },
};

describe("Engine", () => {
  it("`getRemainingSeconds` rounds up partial seconds and clamps to 0", () => {
    const engine = new GameEngine({ now: () => 1_000 });
    expect(engine.getRemainingSeconds(2_100)).toBe(2);
    expect(engine.getRemainingSeconds(1_000)).toBe(0);
    expect(engine.getRemainingSeconds(undefined)).toBe(0);
  });

  it("generates and validates room codes", () => {
    const zeroEngine = new GameEngine({ rng: () => 0 });
    expect(zeroEngine.generateRoomCode()).toBe("AAAAA");

    const engine = new GameEngine();
    expect(engine.validateRoomCode("  ab29z ")).toBe("AB29Z");
    expect(engine.validateRoomCode("AB0CD")).toBeNull();
    expect(engine.validateRoomCode("ABICD")).toBeNull();
    expect(engine.validateRoomCode("ABOCD")).toBeNull();
  });

  it("sanitizes names and normalizes Unicode answers", () => {
    const engine = new GameEngine();
    expect(engine.sanitizeName("  Al.i#c$e/[]  ")).toBe("Alice");
    expect(engine.sanitizeName("   ")).toBe("Player");
    expect(norm("Café — Don’t Stop!")).toBe("cafedontstop");
  });

  it("auto-generates initials and difficulty for custom phrases", () => {
    const engine = new GameEngine();
    expect(engine.createCustomPhrase("   ")).toBeNull();
    const custom = engine.createCustomPhrase("May the Force be with you", "Movie");
    expect(custom).toMatchObject({
      category: "Movie",
      answer: "May the Force be with you",
      initials: "M. T. F. B. W. Y.",
      difficulty: "Medium",
      type: "regular",
    });
  });

  it("builds decks with 2 creative rounds for 5/7 games and 4 for 10/15 games", () => {
    const engine = new GameEngine({ rng: () => 0.25 });
    const deck5 = engine.buildDeck({ rounds: 5, category: "All" }, []);
    expect(deck5).toHaveLength(5);
    expect(deck5.filter((p) => p.type === "creative")).toHaveLength(2);

    const deck7 = engine.buildDeck({ rounds: 7, category: "All" }, []);
    expect(deck7).toHaveLength(7);
    expect(deck7.filter((p) => p.type === "creative")).toHaveLength(2);

    const deck10 = engine.buildDeck({ rounds: 10, category: "All" }, []);
    expect(deck10).toHaveLength(10);
    expect(deck10.filter((p) => p.type === "creative")).toHaveLength(4);

    const prevIds = deck5.map((p) => p.id);
    const rematchDeck = engine.buildDeck({ rounds: 5, category: "All" }, [], prevIds);
    expect(rematchDeck.every((p) => !prevIds.includes(p.id))).toBe(true);
  });

  it("creates initial game state with gameId, roster, and SOLVE_DURATION_SECONDS deadline", () => {
    const engine = new GameEngine({ now: () => 1_000 });
    const { order, phraseMap, state } = engine.createInitialGameState(
      { rounds: 2, category: "All", sound: true },
      [samplePhrase, creativePhrase],
      players,
    );

    expect(order).toEqual(["p1", "creative0"]);
    expect(phraseMap.creative0).toEqual(creativePhrase);
    expect(state.gameId).toBeTruthy();
    expect(state.phase).toBe("solve");
    expect(state.round).toBe(1);
    expect(state.solveDuration).toBe(SOLVE_DURATION_SECONDS);
    expect(state.deadline).toBe(1_000 + SOLVE_DURATION_MS);
    expect(state.roster).toEqual(players);
    expect(state.scores).toEqual({ u1: 0, u2: 0, u3: 0, u4: 0 });
  });

  it("filters eligible answers and voters accurately", () => {
    const engine = new GameEngine();
    expect(
      engine.eligibleAnswer(samplePhrase, { text: "I'll be back", isCorrect: true, name: "A", submittedAt: 1 }),
    ).toBe(false);
    expect(engine.eligibleAnswer(samplePhrase, { text: "   ", isCorrect: false, name: "A", submittedAt: 1 })).toBe(
      false,
    );
    expect(
      engine.eligibleAnswer(samplePhrase, { text: "(no answer)", isCorrect: false, name: "A", submittedAt: 1 }),
    ).toBe(false);
    expect(
      engine.eligibleAnswer(samplePhrase, { text: "I baked beans", isCorrect: false, name: "A", submittedAt: 1 }),
    ).toBe(true);
    expect(
      engine.eligibleAnswer(creativePhrase, { text: "I hate broccoli", isCorrect: false, name: "A", submittedAt: 1 }),
    ).toBe(true);

    const state: GameState = {
      phase: "solve",
      round: 1,
      roster: players,
      answers: {
        u1: { text: "I'll be back", isCorrect: true, name: "Alice", submittedAt: 1 },
        u2: { text: "I baked beans", isCorrect: false, name: "Bob", submittedAt: 2 },
      },
    };
    expect(engine.votersWhoCanVote(state, samplePhrase, players)).toEqual(["u1", "u3", "u4"]);
  });

  it("scores flat +100 for correct answers and 100/50/25 with shared ties for creative votes", () => {
    const engine = new GameEngine();
    const state: GameState = {
      phase: "vote",
      round: 1,
      roster: players,
      scores: { u1: 0, u2: 0, u3: 0, u4: 0 },
      answers: {
        u1: { text: "I'll be back", isCorrect: true, name: "Alice", submittedAt: 1 },
        u2: { text: "Ice bucket", isCorrect: false, name: "Bob", submittedAt: 2 },
        u3: { text: "Igloo battle", isCorrect: false, name: "Cara", submittedAt: 3 },
        u4: { text: "Iguana bus", isCorrect: false, name: "Dan", submittedAt: 4 },
      },
      votes: {
        u1: "u2",
        u2: "u3",
        u3: "u2",
        u4: "u3",
      },
    };

    const result = engine.computeRound(state, samplePhrase);
    expect(result.phase).toBe("results");
    expect(result.lastCorrect).toEqual(["u1"]);
    // u2 and u3 are tied for 1st with 2 votes each -> both get 100
    expect(result.lastRanked).toEqual([
      { id: "u2", count: 2, place: 1, points: 100 },
      { id: "u3", count: 2, place: 1, points: 100 },
    ]);
    expect(result.scores).toEqual({
      u1: CORRECT_POINTS,
      u2: 100,
      u3: 100,
      u4: 0,
    });
  });

  it("skips 2nd place points when two players tie for 1st", () => {
    const engine = new GameEngine();
    const roster5: Record<string, Player> = { ...players, u5: { name: "Eve", isHost: false } };
    const state: GameState = {
      phase: "vote",
      round: 1,
      roster: roster5,
      scores: {},
      answers: {
        u1: { text: "A", isCorrect: false, name: "Alice", submittedAt: 1 },
        u2: { text: "B", isCorrect: false, name: "Bob", submittedAt: 2 },
        u3: { text: "C", isCorrect: false, name: "Cara", submittedAt: 3 },
      },
      votes: {
        u2: "u1",
        u3: "u1",
        u1: "u2",
        u4: "u2",
        u5: "u3",
      },
    };

    const result = engine.computeRound(state, creativePhrase);
    expect(result.lastRanked).toEqual([
      { id: "u1", count: 2, place: 1, points: 100 },
      { id: "u2", count: 2, place: 1, points: 100 },
      { id: "u3", count: 1, place: 3, points: 25 },
    ]);
  });

  it("computes final bonuses (+100 votes, +75 correct) with ties and zero-max guard", () => {
    const engine = new GameEngine();
    const state: GameState = {
      phase: "results",
      round: 2,
      rounds: 2,
      roster: players,
      scores: { u1: 100, u2: 100, u3: 50, u4: 0 },
      roundHistory: [
        {
          round: 1,
          answers: {},
          votes: { u1: "u2", u3: "u2", u2: "u3" },
          ranked: [],
          correct: ["u1"],
        },
      ],
    };

    const finalState = engine.computeFinal(state, 10_000);
    expect(finalState.phase).toBe("final");
    expect(finalState.baseScores).toEqual({ u1: 100, u2: 100, u3: 50, u4: 0 });
    expect(finalState.finalBonus).toEqual({ votes: ["u2"], correct: ["u1"] });
    expect(finalState.scores?.u1).toBe(100 + CORRECT_BONUS);
    expect(finalState.scores?.u2).toBe(100 + VOTE_BONUS);
    expect(finalState.scores?.u3).toBe(50);

    const standings = engine.standings(finalState);
    expect(standings[0]).toMatchObject({ id: "u2", score: 200, rank: 1, bonus: VOTE_BONUS });
    expect(standings[1]).toMatchObject({ id: "u1", score: 175, rank: 2, bonus: CORRECT_BONUS });

    const steps = engine.finaleSteps(finalState);
    expect(steps[0].title).toBe("Crowd favorite");
    expect(steps[1].title).toBe("Most correct answers");
    expect(steps[steps.length - 1].champion).toBe(true);

    const posStart = engine.revealPosition(finalState, 10_000);
    expect(posStart.index).toBe(0);
    const posEnd = engine.revealPosition(finalState, 999_999);
    expect(posEnd.step).toBeNull();

    const emptyFinal = engine.computeFinal(
      { phase: "results", round: 1, rounds: 1, roster: players, scores: { u1: 0, u2: 0 } },
      1_000,
    );
    expect(emptyFinal.finalBonus).toEqual({ votes: [], correct: [] });
  });

  it("checks sameRound identity", () => {
    const a: GameState = { gameId: "g1", round: 1, phase: "solve" };
    expect(sameRound(a, { ...a })).toBe(true);
    expect(sameRound(a, { ...a, phase: "vote" })).toBe(false);
    expect(sameRound(a, { ...a, gameId: "g2" })).toBe(false);
  });
});
