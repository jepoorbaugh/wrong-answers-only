import {
  child,
  get,
  onDisconnect,
  onValue,
  ref,
  runTransaction,
  serverTimestamp,
  set,
  update,
  type Database,
  type DatabaseReference,
} from "firebase/database";
import type { Answer, GamePhase, GameState, Phrase, Player, RoomSettings } from "../types";

export interface RoomSubscriptions {
  onPlayers: (players: Record<string, Player>) => void;
  onState: (state: GameState) => void;
  onSettings: (settings: Partial<RoomSettings>) => void;
  onError: (error: Error) => void;
}

export interface RoomSnapshot {
  state?: { phase?: GamePhase };
}

export interface RoomRepository {
  readonly userId: string;
  createRoom(roomCode: string, hostName: string): Promise<void>;
  getRoom(roomCode: string): Promise<RoomSnapshot | null>;
  joinRoom(roomCode: string, playerName: string): Promise<void>;
  leaveRoom(roomCode: string): Promise<void>;
  registerDisconnect(roomCode: string): void;
  subscribeRoom(roomCode: string, handlers: RoomSubscriptions): () => void;
  getPlayers(roomCode: string): Promise<Record<string, Player>>;
  getState(roomCode: string): Promise<GameState | null>;
  getPhraseMap(roomCode: string): Promise<Record<string, Phrase>>;
  getSettings(roomCode: string): Promise<RoomSettings | null>;
  getAnswers(roomCode: string): Promise<Record<string, Answer>>;
  startGame(
    roomCode: string,
    settings: RoomSettings,
    phraseMap: Record<string, Phrase>,
    customPhrases: Record<string, Phrase>,
    state: GameState,
  ): Promise<void>;
  updatePhraseMapAndState(
    roomCode: string,
    phraseMap: Record<string, Phrase>,
    state: GameState,
  ): Promise<void>;
  updateState(roomCode: string, patch: Partial<GameState>): Promise<void>;
  transactionState(
    roomCode: string,
    updater: (current: GameState | null) => GameState | null | undefined,
  ): Promise<boolean>;
  transactionAnswer(
    roomCode: string,
    playerId: string,
    updater: (current: Answer | null) => Answer,
  ): Promise<boolean>;
  transactionVote(
    roomCode: string,
    playerId: string,
    updater: (current: string | null) => string,
  ): Promise<boolean>;
}

export class RoomDatabase implements RoomRepository {
  constructor(
    private readonly db: Database,
    public readonly userId: string,
  ) {}

  private roomRef(roomCode: string): DatabaseReference {
    return ref(this.db, `rooms/${roomCode}`);
  }

  private playersRef(roomCode: string): DatabaseReference {
    return child(this.roomRef(roomCode), "players");
  }

  private stateRef(roomCode: string): DatabaseReference {
    return child(this.roomRef(roomCode), "state");
  }

  async createRoom(roomCode: string, hostName: string): Promise<void> {
    await set(this.roomRef(roomCode), {
      createdAt: serverTimestamp(),
      hostId: this.userId,
      settings: { rounds: 7, category: "All", sound: true },
      players: {
        [this.userId]: {
          name: hostName,
          isHost: true,
          joinedAt: serverTimestamp(),
        },
      },
      state: {
        phase: "lobby",
        round: 0,
        scores: {},
        used: [],
        answers: {},
        votes: {},
      },
    });
  }

  async getRoom(roomCode: string): Promise<RoomSnapshot | null> {
    const snap = await get(this.roomRef(roomCode));
    if (!snap.exists()) return null;
    return snap.val() as RoomSnapshot;
  }

  async joinRoom(roomCode: string, playerName: string): Promise<void> {
    await set(child(this.playersRef(roomCode), this.userId), {
      name: playerName,
      isHost: false,
      joinedAt: serverTimestamp(),
    });
  }

  async leaveRoom(roomCode: string): Promise<void> {
    await set(child(this.playersRef(roomCode), this.userId), null);
  }

  registerDisconnect(roomCode: string): void {
    void onDisconnect(child(this.playersRef(roomCode), this.userId)).remove();
  }

  subscribeRoom(roomCode: string, handlers: RoomSubscriptions): () => void {
    const unsubscribers = [
      onValue(
        this.playersRef(roomCode),
        (snap) => handlers.onPlayers((snap.val() as Record<string, Player> | null) || {}),
        (error) => handlers.onError(error),
      ),
      onValue(
        this.stateRef(roomCode),
        (snap) => {
          const state = snap.val() as GameState | null;
          if (state) handlers.onState(state);
        },
        (error) => handlers.onError(error),
      ),
      onValue(child(this.roomRef(roomCode), "settings"), (snap) => {
        const settings = (snap.val() as Partial<RoomSettings> | null) || {};
        handlers.onSettings(settings);
      }),
    ];

    return () => {
      unsubscribers.forEach((unsub) => unsub());
    };
  }

  async getPlayers(roomCode: string): Promise<Record<string, Player>> {
    return ((await get(this.playersRef(roomCode))).val() as Record<string, Player> | null) || {};
  }

  async getState(roomCode: string): Promise<GameState | null> {
    return (await get(this.stateRef(roomCode))).val() as GameState | null;
  }

  async getPhraseMap(roomCode: string): Promise<Record<string, Phrase>> {
    return ((await get(child(this.roomRef(roomCode), "phraseMap"))).val() as Record<string, Phrase> | null) || {};
  }

  async getSettings(roomCode: string): Promise<RoomSettings | null> {
    return (await get(child(this.roomRef(roomCode), "settings"))).val() as RoomSettings | null;
  }

  async getAnswers(roomCode: string): Promise<Record<string, Answer>> {
    return ((await get(child(this.stateRef(roomCode), "answers"))).val() as Record<string, Answer> | null) || {};
  }

  async startGame(
    roomCode: string,
    settings: RoomSettings,
    phraseMap: Record<string, Phrase>,
    customPhrases: Record<string, Phrase>,
    state: GameState,
  ): Promise<void> {
    await update(this.roomRef(roomCode), {
      settings,
      phraseMap: { ...phraseMap },
      customPhrases,
    });
    await set(this.stateRef(roomCode), state);
  }

  async updatePhraseMapAndState(
    roomCode: string,
    phraseMap: Record<string, Phrase>,
    state: GameState,
  ): Promise<void> {
    await update(this.roomRef(roomCode), { phraseMap });
    await set(this.stateRef(roomCode), state);
  }

  async updateState(roomCode: string, patch: Partial<GameState>): Promise<void> {
    await update(this.stateRef(roomCode), patch);
  }

  async transactionState(
    roomCode: string,
    updater: (current: GameState | null) => GameState | null | undefined,
  ): Promise<boolean> {
    const result = await runTransaction(this.stateRef(roomCode), updater);
    return result.committed;
  }

  async transactionAnswer(
    roomCode: string,
    playerId: string,
    updater: (current: Answer | null) => Answer,
  ): Promise<boolean> {
    const result = await runTransaction(child(this.stateRef(roomCode), `answers/${playerId}`), updater);
    return result.committed;
  }

  async transactionVote(
    roomCode: string,
    playerId: string,
    updater: (current: string | null) => string,
  ): Promise<boolean> {
    const result = await runTransaction(child(this.stateRef(roomCode), `votes/${playerId}`), updater);
    return result.committed;
  }
}
