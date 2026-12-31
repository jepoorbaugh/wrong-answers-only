import { describe, expect, it, vi } from "vitest";
import type { Database } from "firebase/database";

const mocks = vi.hoisted(() => ({
  ref: vi.fn((_db: unknown, path: string) => ({ path })),
  child: vi.fn((parent: { path: string }, path: string) => ({ path: `${parent.path}/${path}` })),
  onValue: vi.fn(() => vi.fn()),
}));

vi.mock("firebase/database", () => ({
  ref: mocks.ref,
  child: mocks.child,
  onValue: mocks.onValue,
  get: vi.fn(),
  set: vi.fn(),
  update: vi.fn(),
  onDisconnect: vi.fn(),
  runTransaction: vi.fn(),
  serverTimestamp: vi.fn(),
}));

import { RoomDatabase } from "./roomDb";

describe("RoomDatabase", () => {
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
});
