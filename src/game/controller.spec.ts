import { describe, expect, it, vi } from "vitest";
import { GameController } from "./controller";
import { GAME_VERSION, GameEngine } from "./engine";
import type { RoomRepository } from "../server/roomDb";
import type { GameView } from "../ui";
import type { GameState, Phrase, Player } from "../types";

function createMockUI(): GameView {
  return {
    bindHandlers: vi.fn(),
    showScreen: vi.fn(),
    showToast: vi.fn(),
    setConnectionStatus: vi.fn(),
    getPlayerName: vi.fn(() => "Alice"),
    getRoomCodeInput: vi.fn(() => "ABCDE"),
    setRoomDisplay: vi.fn(),
    getRoomSettings: vi.fn(() => ({ rounds: 5, category: "All", sound: true })),
    renderPlayers: vi.fn(),
    renderRoundHeader: vi.fn(),
    showGameSubArea: vi.fn(),
    getAnswerInput: vi.fn(() => "I baked beans"),
    setAnswerInput: vi.fn(),
    setAnswerLocked: vi.fn(),
    setSolveStatus: vi.fn(),
    renderVoteList: vi.fn(),
    disableVoteButtons: vi.fn(),
    setVoteStatus: vi.fn(),
    renderRoundResults: vi.fn(),
    setResultsControls: vi.fn(),
    setNextRoundDisabled: vi.fn(),
    renderFinaleStep: vi.fn(),
    showLeaderboard: vi.fn(),
    startCountdown: vi.fn(),
    stopCountdown: vi.fn(),
    promptCustomPhrase: vi.fn(() => ({ answer: "Break a leg", category: "Quote" })),
    copyToClipboard: vi.fn(async () => true),
    playSound: vi.fn(),
    celebrate: vi.fn(),
  };
}

function createMockRepo(overrides: Partial<RoomRepository> = {}): RoomRepository {
  return {
    userId: "u1",
    createRoom: vi.fn(async () => true),
    getRoom: vi.fn(async () => ({ version: GAME_VERSION, hostId: "u2", state: { phase: "lobby" as const } })),
    joinRoom: vi.fn(async () => undefined),
    leaveRoom: vi.fn(async () => undefined),
    registerDisconnect: vi.fn(),
    cancelDisconnect: vi.fn(async () => undefined),
    subscribeRoom: vi.fn(() => vi.fn()),
    getPlayers: vi.fn(async () => ({
      u1: { name: "Alice", isHost: true },
      u2: { name: "Bob", isHost: false },
    })),
    getState: vi.fn(async () => null),
    getPhraseMap: vi.fn(async () => ({})),
    getSettings: vi.fn(async () => ({ rounds: 5, category: "All", sound: true })),
    startGame: vi.fn(async () => undefined),
    transactionState: vi.fn(async () => ({ committed: true, value: null })),
    ...overrides,
  };
}

describe("GameController (V6)", () => {
  it("retries room creation when a code collision occurs", async () => {
    const ui = createMockUI();
    const createRoom = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const repo = createMockRepo({ createRoom });
    const controller = new GameController(ui, new GameEngine({ rng: () => 0.1 }), repo);

    await controller.createRoom();
    expect(createRoom).toHaveBeenCalledTimes(2);
    expect(ui.showScreen).toHaveBeenCalledWith("lobby");
  });

  it("rejects joining rooms with an outdated version or when user is already host", async () => {
    const ui = createMockUI();
    const oldRepo = createMockRepo({
      getRoom: vi.fn(async () => ({ version: 5, hostId: "u2", state: { phase: "lobby" as const } })),
    });
    const controller1 = new GameController(ui, new GameEngine(), oldRepo);
    await controller1.joinRoom();
    expect(oldRepo.joinRoom).not.toHaveBeenCalled();
    expect(ui.showToast).toHaveBeenCalledWith(expect.stringContaining("older version"));

    const hostRepo = createMockRepo({
      getRoom: vi.fn(async () => ({ version: GAME_VERSION, hostId: "u1", state: { phase: "lobby" as const } })),
    });
    const controller2 = new GameController(ui, new GameEngine(), hostRepo);
    await controller2.joinRoom();
    expect(hostRepo.joinRoom).not.toHaveBeenCalled();
    expect(ui.showToast).toHaveBeenCalledWith(expect.stringContaining("already the host"));
  });

  it("starts a V6 game atomically with creative rounds when in lobby", async () => {
    const ui = createMockUI();
    let onState!: (s: GameState) => void;
    const repo = createMockRepo({
      subscribeRoom: vi.fn((_code, handlers) => {
        onState = handlers.onState;
        return vi.fn();
      }),
    });
    const controller = new GameController(ui, new GameEngine({ now: () => 1_000 }), repo);
    await controller.createRoom();
    onState({ phase: "lobby", round: 0 });

    await controller.startGame();
    expect(repo.startGame).toHaveBeenCalledTimes(1);
    const [, , phraseMap, state] = (repo.startGame as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(state.rounds).toBe(5);
    expect(state.solveDuration).toBe(40);
    expect(Object.values(phraseMap as Record<string, Phrase>).filter((p) => p.type === "creative")).toHaveLength(2);
  });

  it("allows local skip to leaderboard during final reveal and cleans up on leave", async () => {
    const ui = createMockUI();
    const unsub = vi.fn();
    let onState!: (s: GameState) => void;
    const repo = createMockRepo({
      subscribeRoom: vi.fn((_code, handlers) => {
        onState = handlers.onState;
        return unsub;
      }),
    });
    const controller = new GameController(ui, new GameEngine({ now: () => 10_000 }), repo);
    await controller.createRoom();

    const roster: Record<string, Player> = {
      u1: { name: "Alice", isHost: true },
      u2: { name: "Bob", isHost: false },
    };
    const finalState: GameState = {
      gameId: "g1",
      phase: "final",
      round: 5,
      rounds: 5,
      roster,
      scores: { u1: 200, u2: 100 },
      baseScores: { u1: 100, u2: 100 },
      finalBonus: { votes: ["u1"], correct: [] },
      finalStats: { u1: { votes: 2, correct: 0 }, u2: { votes: 0, correct: 0 } },
      finaleStartedAt: 10_000,
    };

    onState(finalState);
    expect(ui.renderFinaleStep).toHaveBeenCalled();

    controller.viewLeaderboardNow();
    expect(ui.showLeaderboard).toHaveBeenCalled();

    await controller.leave();
    expect(unsub).toHaveBeenCalled();
    expect(repo.cancelDisconnect).toHaveBeenCalled();
    expect(repo.leaveRoom).toHaveBeenCalled();
    expect(ui.showScreen).toHaveBeenLastCalledWith("join");
  });
});
