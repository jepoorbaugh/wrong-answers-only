import { describe, expect, it, vi } from "vitest";
import { GameController } from "./controller";
import { GameEngine } from "./engine";
import type { GameView } from "../ui";
import type { RoomRepository } from "../server/roomDb";

function createMockView(): GameView {
  return {
    bindHandlers: vi.fn(),
    showScreen: vi.fn(),
    showToast: vi.fn(),
    setConnectionStatus: vi.fn(),
    getPlayerName: vi.fn(() => "Alice"),
    getRoomCodeInput: vi.fn(() => "ABCDE"),
    setRoomDisplay: vi.fn(),
    getRoomSettings: vi.fn(() => ({ rounds: 7, category: "All", sound: true })),
    renderPlayers: vi.fn(),
    renderRoundHeader: vi.fn(),
    showGameSubArea: vi.fn(),
    getAnswerInput: vi.fn(() => ""),
    clearAnswerInput: vi.fn(),
    setAnswerLocked: vi.fn(),
    renderVoteList: vi.fn(),
    renderRoundResults: vi.fn(),
    setResultsControls: vi.fn(),
    renderFinal: vi.fn(),
    startCountdown: vi.fn(),
    stopCountdown: vi.fn(),
    promptCustomPhrase: vi.fn(() => null),
    copyToClipboard: vi.fn(async () => true),
    playSound: vi.fn(),
    celebrate: vi.fn(),
  };
}

function createMockRepo(overrides: Partial<RoomRepository> = {}): RoomRepository {
  return {
    userId: "u1",
    createRoom: vi.fn(async () => {}),
    getRoom: vi.fn(async () => ({ state: { phase: "lobby" as const } })),
    joinRoom: vi.fn(async () => {}),
    leaveRoom: vi.fn(async () => {}),
    registerDisconnect: vi.fn(),
    subscribeRoom: vi.fn(() => () => {}),
    getPlayers: vi.fn(async () => ({})),
    getState: vi.fn(async () => null),
    getPhraseMap: vi.fn(async () => ({})),
    getSettings: vi.fn(async () => null),
    getAnswers: vi.fn(async () => ({})),
    startGame: vi.fn(async () => {}),
    updatePhraseMapAndState: vi.fn(async () => {}),
    updateState: vi.fn(async () => {}),
    transactionState: vi.fn(async () => true),
    transactionAnswer: vi.fn(async () => true),
    transactionVote: vi.fn(async () => true),
    ...overrides,
  };
}

describe("GameController", () => {
  it("shows setup toast when createRoom or joinRoom is called without a repository", async () => {
    const ui = createMockView();
    const controller = new GameController(ui, new GameEngine());

    await controller.createRoom();
    await controller.joinRoom();

    expect(ui.showToast).toHaveBeenCalledTimes(2);
    expect(ui.showToast).toHaveBeenNthCalledWith(1, "Finish Firebase setup first, then refresh this page.");
    expect(ui.showToast).toHaveBeenNthCalledWith(2, "Finish Firebase setup first, then refresh this page.");
  });

  it("prevents non-hosts from starting games, adding custom phrases, advancing rounds, or rematching", async () => {
    const ui = createMockView();
    const repo = createMockRepo();
    const controller = new GameController(ui, new GameEngine(), repo);

    await controller.joinRoom();
    await controller.startGame();
    controller.addCustomPhrase();
    await controller.nextRound();
    await controller.rematch();

    expect(repo.startGame).not.toHaveBeenCalled();
    expect(ui.promptCustomPhrase).not.toHaveBeenCalled();
    expect(repo.updateState).not.toHaveBeenCalled();
    expect(repo.updatePhraseMapAndState).not.toHaveBeenCalled();
    expect(ui.showToast).toHaveBeenCalledWith("Ask the host to start the rematch.");
  });

  it("rejects blank manual answers with a toast and does not submit", async () => {
    const ui = createMockView();
    vi.mocked(ui.getAnswerInput).mockReturnValue("   ");
    const repo = createMockRepo({
      getState: vi.fn(async () => ({ phase: "solve" as const, round: 1, answers: {} })),
    });
    const controller = new GameController(ui, new GameEngine(), repo);

    await controller.joinRoom();
    await controller.submitAnswer(false);

    expect(ui.showToast).toHaveBeenCalledWith("Write an answer first!");
    expect(repo.transactionAnswer).not.toHaveBeenCalled();
  });

  it("copies room code and falls back to showing the code on clipboard failure", async () => {
    const ui = createMockView();
    const repo = createMockRepo();
    const controller = new GameController(ui, new GameEngine({ rng: () => 0 }), repo);

    await controller.createRoom();
    await controller.copyRoomCode();
    expect(ui.copyToClipboard).toHaveBeenCalledWith("AAAAA");
    expect(ui.showToast).toHaveBeenLastCalledWith("Room code copied!");

    vi.mocked(ui.copyToClipboard).mockResolvedValueOnce(false);
    await controller.copyRoomCode();
    expect(ui.showToast).toHaveBeenLastCalledWith("Room code: AAAAA");
  });

  it("surfaces DB errors during createRoom and joinRoom as toast messages", async () => {
    const ui = createMockView();
    const repo = createMockRepo({
      createRoom: vi.fn(async () => {
        throw new Error("permission denied");
      }),
      getRoom: vi.fn(async () => {
        throw new Error("network down");
      }),
    });
    const controller = new GameController(ui, new GameEngine(), repo);

    await controller.createRoom();
    expect(ui.showToast).toHaveBeenLastCalledWith("Couldn't create room: permission denied");

    await controller.joinRoom();
    expect(ui.showToast).toHaveBeenLastCalledWith("Couldn't join: network down");
  });
});
