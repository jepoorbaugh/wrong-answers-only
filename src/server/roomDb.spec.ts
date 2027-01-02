import { describe, expect, it, vi } from "vitest";
import type { Database } from "firebase/database";

const mocks = vi.hoisted(() => ({
  ref: vi.fn((_db: unknown, path: string) => ({ path })),
  child: vi.fn((parent: { path: string }, path: string) => ({ path: `${parent.path}/${path}` })),
  onValue: vi.fn(() => vi.fn()),
  update: vi.fn(() => Promise.resolve()),
  runTransaction: vi.fn(),
  cancel: vi.fn(() => Promise.resolve()),
  remove: vi.fn(() => Promise.resolve()),
  onDisconnect: vi.fn(),
}));

mocks.onDisconnect.mockImplementation(() => ({
  cancel: mocks.cancel,
  remove: mocks.remove,
}));

vi.mock("firebase/database", () => ({
  ref: mocks.ref,
  child: mocks.child,
  onValue: mocks.onValue,
  get: vi.fn(),
  set: vi.fn(),
  update: mocks.update,
  onDisconnect: mocks.onDisconnect,
  runTransaction: mocks.runTransaction,
  serverTimestamp: vi.fn(() => ({ ".sv": "timestamp" })),
}));

import { RoomDatabase } from "./roomDb";

describe("RoomDatabase (V6)", () => {
  it("returns an unsubscribe function from subscribeRoom that cleans up all 3 listeners", () => {
    const unsub1 = vi.fn();
    const unsub2 = vi.fn();
    const unsub3 = vi.fn();
    mocks.onValue.mockReturnValueOnce(unsub1).mockReturnValueOnce(unsub2).mockReturnValueOnce(unsub3);

    const repo = new RoomDatabase({} as Database, "u1");
    const unsubscribe = repo.subscribeRoom("ABCDE", {
      onPlayers: vi.fn(),
      onState: vi.fn(),
      onSettings: vi.fn(),
      onError: vi.fn(),
    });

    expect(mocks.onValue).toHaveBeenCalledTimes(3);
    unsubscribe();
    expect(unsub1).toHaveBeenCalledTimes(1);
    expect(unsub2).toHaveBeenCalledTimes(1);
    expect(unsub3).toHaveBeenCalledTimes(1);
  });

  it("creates rooms with a transaction and version 6", async () => {
    mocks.runTransaction.mockImplementationOnce(async (_ref, updater: (cur: unknown) => unknown) => {
      const next = updater(null);
      expect(next).toMatchObject({ version: 6, hostId: "u1" });
      return { committed: true };
    });

    const repo = new RoomDatabase({} as Database, "u1");
    const committed = await repo.createRoom("ABCDE", "Alice");
    expect(committed).toBe(true);
  });

  it("publishes settings, phraseMap, and state atomically on startGame", async () => {
    const repo = new RoomDatabase({} as Database, "u1");
    await repo.startGame(
      "ABCDE",
      { rounds: 5, category: "All", sound: true },
      { p1: { id: "p1", category: "Movie", initials: "I. B. B.", answer: "I'll be back" } },
      { phase: "solve", round: 1, rounds: 5 },
    );

    expect(mocks.update).toHaveBeenCalledWith(
      { path: "rooms/ABCDE" },
      expect.objectContaining({
        settings: { rounds: 5, category: "All", sound: true },
        phraseMap: expect.any(Object),
        state: { phase: "solve", round: 1, rounds: 5 },
      }),
    );
  });

  it("cancels onDisconnect cleanly", async () => {
    const repo = new RoomDatabase({} as Database, "u1");
    await repo.cancelDisconnect("ABCDE");
    expect(mocks.cancel).toHaveBeenCalled();
  });
});
