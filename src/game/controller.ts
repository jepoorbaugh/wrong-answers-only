import { DEFAULT_ROUNDS, GameEngine } from "./engine";
import type { GameView } from "../ui";
import type { RoomRepository } from "../server/roomDb";
import type { GamePhase, GameState, Phrase } from "../types";

export class GameController {
  private repo: RoomRepository | null = null;
  private room: string | null = null;
  private unsubscribeRoom: (() => void) | null = null;
  private isHost = false;
  private myName = "";
  private lastPhase: GamePhase | "" = "";
  private lastRound = -1;
  private sound = true;
  private readonly localCustom: Phrase[] = [];
  private roomPhrases: Record<string, Phrase> = {};

  constructor(
    private readonly ui: GameView,
    private readonly engine: GameEngine,
    repo?: RoomRepository,
  ) {
    this.repo = repo ?? null;
  }

  attachRepository(repo: RoomRepository): void {
    this.repo = repo;
  }

  bindUI(): void {
    this.ui.bindHandlers({
      onCreateRoom: () => void this.createRoom(),
      onJoinRoom: () => void this.joinRoom(),
      onStartGame: () => void this.startGame(),
      onSubmitAnswer: () => void this.submitAnswer(false),
      onSkipVote: () => void this.skipVote(),
      onNextRound: () => void this.nextRound(),
      onLeave: () => void this.leave(),
      onCopyCode: () => void this.copyRoomCode(),
      onAddCustom: () => this.addCustomPhrase(),
      onRematch: () => void this.rematch(),
      onNewRoom: () => void this.leave(),
    });
  }

  private requireReady(): RoomRepository | null {
    if (!this.repo) {
      this.ui.showToast("Finish Firebase setup first, then refresh this page.");
      return null;
    }
    return this.repo;
  }

  private listenRoom(): void {
    if (!this.repo || !this.room) return;
    this.clearListeners();

    const roomCode = this.room;
    this.unsubscribeRoom = this.repo.subscribeRoom(roomCode, {
      onPlayers: (players) => {
        this.ui.renderPlayers(players, this.repo?.userId, this.isHost);
      },
      onState: (state) => {
        void this.renderState(state);
      },
      onSettings: (settings) => {
        this.sound = settings.sound !== false;
      },
      onError: (error) => {
        this.ui.showToast(error.message);
      },
    });

    this.repo.registerDisconnect(roomCode);
    this.ui.setRoomDisplay(roomCode);
    this.ui.showScreen("lobby");
  }

  private clearListeners(): void {
    this.unsubscribeRoom?.();
    this.unsubscribeRoom = null;
  }

  async createRoom(): Promise<void> {
    const repo = this.requireReady();
    if (!repo) return;

    this.myName = this.engine.sanitizeName(this.ui.getPlayerName());
    this.room = this.engine.generateRoomCode();
    this.isHost = true;

    try {
      await repo.createRoom(this.room, this.myName);
      this.listenRoom();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      this.ui.showToast(`Couldn't create room: ${message}`);
    }
  }

  async joinRoom(): Promise<void> {
    const repo = this.requireReady();
    if (!repo) return;

    this.myName = this.engine.sanitizeName(this.ui.getPlayerName());
    const validCode = this.engine.validateRoomCode(this.ui.getRoomCodeInput());
    this.isHost = false;

    if (!validCode) {
      this.ui.showToast("Enter a valid 5-character room code.");
      return;
    }
    this.room = validCode;

    try {
      const data = await repo.getRoom(validCode);
      if (!data) {
        this.ui.showToast("That room doesn't exist. Check the code.");
        return;
      }
      if (data.state?.phase !== "lobby") {
        this.ui.showToast("That game has already started.");
        return;
      }
      await repo.joinRoom(validCode, this.myName);
      this.listenRoom();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      this.ui.showToast(`Couldn't join: ${message}`);
    }
  }

  addCustomPhrase(): void {
    if (!this.isHost) return;
    const input = this.ui.promptCustomPhrase();
    if (!input) return;

    const item = this.engine.createCustomPhrase(input.answer, input.initials, input.category);
    if (!item) return;

    this.localCustom.push(item);
    this.ui.showToast("Custom phrase added for this host's game.");
  }

  async copyRoomCode(): Promise<void> {
    if (!this.room) return;
    const ok = await this.ui.copyToClipboard(this.room);
    this.ui.showToast(ok ? "Room code copied!" : `Room code: ${this.room}`);
  }

  async startGame(): Promise<void> {
    if (!this.isHost || !this.repo || !this.room) return;

    const settings = this.ui.getRoomSettings();
    const deck = this.engine.chooseDeck(settings, this.localCustom);
    if (deck.length < settings.rounds) {
      this.ui.showToast("Not enough phrases in that category for this many rounds.");
      return;
    }

    const players = await this.repo.getPlayers(this.room);
    const { phraseMap, state } = this.engine.createInitialGameState(settings, deck, Object.keys(players), true);
    const customObj: Record<string, Phrase> = {};
    this.localCustom.forEach((p) => {
      customObj[p.id] = p;
    });

    await this.repo.startGame(this.room, settings, phraseMap, customObj, state);
    this.sound = settings.sound;
    this.ui.showToast("Game on!");
  }

  async renderState(state: GameState): Promise<void> {
    if (!this.repo || !this.room) return;

    if (state.phase === "lobby") {
      this.ui.showScreen("lobby");
      return;
    }
    if (state.phase === "final") {
      this.ui.showScreen("final");
      await this.renderFinal(state);
      return;
    }

    this.ui.showScreen("game");
    this.roomPhrases = await this.repo.getPhraseMap(this.room);
    const phrase = this.engine.getCurrentPhrase(state, this.roomPhrases);
    if (!phrase) {
      this.ui.showToast("Phrase data missing. Please start a new room.");
      return;
    }

    this.ui.renderRoundHeader(
      state.round,
      state.rounds || DEFAULT_ROUNDS,
      phrase,
      state.round === state.doubleRound,
    );
    this.ui.showGameSubArea(state.phase);

    if (state.phase === "solve") {
      const mine = state.answers?.[this.repo.userId];
      this.ui.setAnswerLocked(!!mine, mine ? "Answer locked in. Waiting for everyone…" : "");
      if (state.round !== this.lastRound || this.lastPhase !== state.phase) {
        this.ui.clearAnswerInput();
        this.lastRound = state.round;
      }
      this.ui.startCountdown(
        "solve",
        () => this.engine.getRemainingSeconds(state.deadline),
        () => {
          if (this.isHost) void this.advanceExpired("solve");
        },
      );
      if (this.isHost) void this.checkPhaseComplete(state);
    } else if (state.phase === "vote") {
      const wrongEntries = Object.entries(state.answers || {}).filter(([, a]) => !a.isCorrect);
      const shuffled = this.engine.shuffle(wrongEntries);
      this.ui.renderVoteList(shuffled, this.repo.userId, state.votes?.[this.repo.userId], (playerId) => {
        void this.castVote(playerId);
      });
      this.ui.startCountdown(
        "vote",
        () => this.engine.getRemainingSeconds(state.voteDeadline),
        () => {
          if (this.isHost) void this.advanceExpired("vote");
        },
      );
      if (this.isHost) void this.checkPhaseComplete(state);
    } else if (state.phase === "results") {
      this.ui.renderRoundResults(state, phrase);
      this.ui.setResultsControls(this.isHost);
    }

    this.lastPhase = state.phase;
  }

  async checkPhaseComplete(state: GameState): Promise<void> {
    if (!this.repo || !this.room) return;
    try {
      const players = await this.repo.getPlayers(this.room);
      const latest = await this.repo.getState(this.room);
      if (!latest || latest.phase !== state.phase) return;

      const ids = Object.keys(players);
      const answers = latest.answers || {};
      const votes = latest.votes || {};

      if (state.phase === "solve" && this.engine.allPlayersActed(ids, answers)) {
        if (this.engine.shouldStartVoting(answers)) {
          await this.repo.transactionState(this.room, (cur) =>
            cur && cur.phase === "solve" ? this.engine.createVoteState(cur) : cur,
          );
        } else {
          await this.finishRound();
        }
      } else if (state.phase === "vote" && this.engine.allPlayersActed(ids, votes)) {
        await this.finishRound();
      }
    } catch (e) {
      console.error("Phase check failed", e);
    }
  }

  async submitAnswer(auto = false): Promise<void> {
    if (!this.repo || !this.room) return;
    const state = await this.repo.getState(this.room);
    if (!state || state.phase !== "solve" || state.answers?.[this.repo.userId]) return;

    const text = this.ui.getAnswerInput().trim().slice(0, 120);
    if (!text && !auto) {
      this.ui.showToast("Write an answer first!");
      return;
    }

    const phrase = this.engine.getCurrentPhrase(state, this.roomPhrases);
    if (!phrase) return;

    const answer = this.engine.buildAnswer(text, this.myName, phrase, auto);
    const committed = await this.repo.transactionAnswer(this.room, this.repo.userId, (cur) => cur || answer);
    if (committed) {
      this.ui.setAnswerLocked(true, "Locked in! Waiting…");
      this.ui.playSound("submit", this.sound);
      if (answer.isCorrect) this.ui.showToast("Nailed it!");
    }
  }

  async advanceExpired(phase: "solve" | "vote"): Promise<void> {
    if (!this.repo || !this.room) return;
    const latest = await this.repo.getState(this.room);
    if (!latest || latest.phase !== phase) return;

    if (phase === "solve") {
      const players = await this.repo.getPlayers(this.room);
      const answers = latest.answers || {};
      const missing = Object.keys(players).filter((id) => !answers[id]);

      for (const id of missing) {
        await this.repo.transactionAnswer(this.room, id, (cur) => cur || this.engine.buildMissingAnswer(players[id].name));
      }

      const updatedAnswers = await this.repo.getAnswers(this.room);
      if (this.engine.shouldStartVoting(updatedAnswers)) {
        await this.repo.transactionState(this.room, (cur) =>
          cur && cur.phase === "solve" ? this.engine.createVoteState(cur) : cur,
        );
      } else {
        await this.finishRound();
      }
    } else if (phase === "vote") {
      await this.finishRound();
    }
  }

  async castVote(targetPlayerId: string): Promise<void> {
    if (!this.repo || !this.room) return;
    const state = await this.repo.getState(this.room);
    if (!state || !this.engine.isValidVote(state, this.repo.userId, targetPlayerId)) return;

    const committed = await this.repo.transactionVote(this.room, this.repo.userId, (cur) => cur || targetPlayerId);
    if (committed) {
      this.ui.playSound("vote", this.sound);
      this.ui.showToast("Vote locked!");
    }
  }

  async skipVote(): Promise<void> {
    if (!this.repo || !this.room) return;
    const state = await this.repo.getState(this.room);
    if (!state || state.phase !== "vote" || state.votes?.[this.repo.userId]) return;

    await this.repo.transactionVote(this.room, this.repo.userId, (cur) => cur || "skip");
  }

  async finishRound(): Promise<void> {
    if (!this.repo || !this.room) return;
    const state = await this.repo.getState(this.room);
    if (!state || !["solve", "vote"].includes(state.phase)) return;

    const players = await this.repo.getPlayers(this.room);
    const committed = await this.repo.transactionState(this.room, (current) => {
      if (!current || !["solve", "vote"].includes(current.phase)) return;
      return this.engine.applyRoundResults(current, players);
    });

    if (committed) {
      this.ui.playSound("win", this.sound);
    }
  }

  async nextRound(): Promise<void> {
    if (!this.isHost || !this.repo || !this.room) return;
    const state = await this.repo.getState(this.room);
    if (!state || state.phase !== "results") return;

    await this.repo.updateState(this.room, this.engine.createNextRoundPatch(state));
  }

  private async renderFinal(state: GameState): Promise<void> {
    if (!this.repo || !this.room) return;
    const players = await this.repo.getPlayers(this.room);
    const entries = this.engine.computeLeaderboard(state.scores || {}, players);
    const awards = this.engine.computeAwards(entries, state.roundHistory || []);
    this.ui.renderFinal(entries, awards);
    this.ui.celebrate();
    this.ui.playSound("win", this.sound);
  }

  async rematch(): Promise<void> {
    if (!this.isHost || !this.repo || !this.room) {
      this.ui.showToast("Ask the host to start the rematch.");
      return;
    }

    const players = await this.repo.getPlayers(this.room);
    const settings = (await this.repo.getSettings(this.room)) || {
      rounds: DEFAULT_ROUNDS,
      category: "All",
      sound: true,
    };
    const deck = this.engine.chooseDeck(settings, this.localCustom);
    if (deck.length < settings.rounds) {
      this.ui.showToast("Not enough phrases.");
      return;
    }

    const { phraseMap, state } = this.engine.createInitialGameState(settings, deck, Object.keys(players), false);
    await this.repo.updatePhraseMapAndState(this.room, phraseMap, state);
  }

  async leave(): Promise<void> {
    if (this.repo && this.room) {
      try {
        await this.repo.leaveRoom(this.room);
      } catch {
        // Ignore cleanup errors on leave
      }
    }
    this.clearListeners();
    this.ui.stopCountdown();
    this.room = null;
    this.isHost = false;
    this.roomPhrases = {};
    this.ui.showScreen("join");
  }
}
