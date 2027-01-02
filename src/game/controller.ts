import { DEFAULT_ROUNDS, GAME_VERSION, GameEngine, sameRound } from "./engine";
import type { GameView } from "../ui";
import type { RoomRepository } from "../server/roomDb";
import type { GameState, Phrase, Player, RoomSettings } from "../types";

export class GameController {
  private repo: RoomRepository | null = null;
  private room: string | null = null;
  private unsubscribeRoom: (() => void) | null = null;
  private isHost = false;
  private myName = "";
  private sound = true;
  private localCustom: Phrase[] = [];
  private roomPhrases: Record<string, Phrase> = {};
  private loadedGameId: string | null = null;
  private latestState: GameState | null = null;
  private playersCache: Record<string, Player> = {};
  private renderGeneration = 0;
  private activeKey = "";
  private finaleHandle: ReturnType<typeof setInterval> | undefined;
  private finaleGameId: string | null = null;
  private finaleLocalSkip = false;
  private lastFinaleIndex = -1;
  private actionBusy = false;
  private phaseBusy = false;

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
      onShowRules: () => this.ui.showScreen("rules"),
      onBackFromRules: () => this.ui.showScreen("join"),
      onCreateRoom: () => void this.createRoom(),
      onJoinRoom: () => void this.joinRoom(),
      onStartGame: () => void this.startGame(),
      onSubmitAnswer: () => void this.submitAnswer(),
      onNextRound: () => void this.nextRound(),
      onLeave: () => void this.leave(),
      onCopyCode: () => void this.copyRoomCode(),
      onAddCustom: () => this.addCustomPhrase(),
      onRematch: () => void this.rematch(),
      onNewRoom: () => void this.leave(),
      onAdvanceFinale: () => void this.advanceFinale(),
      onViewLeaderboard: () => this.viewLeaderboardNow(),
    });
  }

  private requireReady(): RoomRepository | null {
    if (!this.repo) {
      this.ui.showToast("Still connecting. Please try again in a moment.");
      return null;
    }
    return this.repo;
  }

  private stopTimers(): void {
    this.ui.stopCountdown();
    clearInterval(this.finaleHandle);
    this.finaleHandle = undefined;
  }

  private clearListeners(): void {
    this.unsubscribeRoom?.();
    this.unsubscribeRoom = null;
  }

  private listenRoom(): void {
    if (!this.repo || !this.room) return;
    this.clearListeners();

    this.activeKey = "";
    this.latestState = null;
    this.loadedGameId = null;
    this.roomPhrases = {};
    this.finaleGameId = null;
    this.finaleLocalSkip = false;

    const roomCode = this.room;
    this.unsubscribeRoom = this.repo.subscribeRoom(roomCode, {
      onPlayers: (players) => {
        this.playersCache = players;
        this.ui.renderPlayers(players, this.repo?.userId, this.isHost);
        if (this.isHost && this.latestState) {
          void this.checkPhaseComplete(this.latestState);
        }
      },
      onState: (state) => {
        this.latestState = state;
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

  async createRoom(): Promise<void> {
    const repo = this.requireReady();
    if (!repo || this.actionBusy) return;
    this.actionBusy = true;

    try {
      this.myName = this.engine.sanitizeName(this.ui.getPlayerName());
      for (let i = 0; i < 5; i++) {
        const code = this.engine.generateRoomCode();
        const committed = await repo.createRoom(code, this.myName);
        if (committed) {
          this.room = code;
          this.isHost = true;
          this.listenRoom();
          return;
        }
      }
      this.ui.showToast("Couldn't find an available room code. Try again.");
    } catch (e) {
      this.ui.showToast(e instanceof Error ? e.message : "Couldn't create room.");
    } finally {
      this.actionBusy = false;
    }
  }

  async joinRoom(): Promise<void> {
    const repo = this.requireReady();
    if (!repo || this.actionBusy) return;
    this.actionBusy = true;

    try {
      this.myName = this.engine.sanitizeName(this.ui.getPlayerName());
      const validCode = this.engine.validateRoomCode(this.ui.getRoomCodeInput());
      this.isHost = false;

      if (!validCode) {
        this.ui.showToast("Enter a valid 5-character room code.");
        return;
      }

      const data = await repo.getRoom(validCode);
      if (!data) {
        this.ui.showToast("That room doesn't exist. Check the code.");
        return;
      }
      if (data.version !== GAME_VERSION) {
        this.ui.showToast(`This room uses an older version. Refresh your game and create a new V${GAME_VERSION} room.`);
        return;
      }
      if (data.state?.phase !== "lobby") {
        this.ui.showToast("That game has already started.");
        return;
      }
      if (data.hostId === repo.userId) {
        this.ui.showToast("You are already the host. Use another device or private browsing for a second player.");
        return;
      }

      this.room = validCode;
      await repo.joinRoom(validCode, this.myName);
      this.listenRoom();
    } catch (e) {
      this.ui.showToast(e instanceof Error ? e.message : "Couldn't join room.");
    } finally {
      this.actionBusy = false;
    }
  }

  addCustomPhrase(): void {
    if (!this.isHost) return;
    const input = this.ui.promptCustomPhrase();
    if (!input) return;

    const item = this.engine.createCustomPhrase(input.answer, input.category);
    if (!item) return;

    this.localCustom.push(item);
    this.ui.showToast("Custom phrase added. Its initials were generated automatically.");
  }

  async copyRoomCode(): Promise<void> {
    if (!this.room) return;
    const ok = await this.ui.copyToClipboard(this.room);
    this.ui.showToast(ok ? "Room code copied!" : `Room code: ${this.room}`);
  }

  private async newGame(settings: RoomSettings, previousIds: string[] = []): Promise<void> {
    if (!this.isHost || !this.repo || !this.room || this.actionBusy) return;
    this.actionBusy = true;

    try {
      const players = await this.repo.getPlayers(this.room);
      if (Object.keys(players).length < 2) {
        this.ui.showToast("Invite at least one more player.");
        return;
      }
      const deck = this.engine.buildDeck(settings, this.localCustom, previousIds);
      if (deck.length !== settings.rounds) {
        this.ui.showToast("Not enough phrases in this category. Choose fewer rounds or Everything mixed.");
        return;
      }
      const { phraseMap, state } = this.engine.createInitialGameState(settings, deck, players);
      await this.repo.startGame(this.room, settings, phraseMap, state);
      this.sound = settings.sound;
      this.ui.showToast("Game on!");
    } catch (e) {
      this.ui.showToast(e instanceof Error ? e.message : "Couldn't start game.");
    } finally {
      this.actionBusy = false;
    }
  }

  async startGame(): Promise<void> {
    if (this.latestState?.phase !== "lobby") return;
    await this.newGame(this.ui.getRoomSettings());
  }

  async renderState(state: GameState): Promise<void> {
    if (!this.repo || !this.room) return;
    const gen = ++this.renderGeneration;

    if (state.phase === "lobby") {
      this.stopTimers();
      this.ui.showScreen("lobby");
      return;
    }
    if (state.phase === "final") {
      this.ui.stopCountdown();
      this.ui.showScreen("final");
      this.renderFinal(state);
      return;
    }

    if (state.gameId !== this.loadedGameId) {
      const map = await this.repo.getPhraseMap(this.room);
      if (gen !== this.renderGeneration) return;
      this.roomPhrases = map;
      this.loadedGameId = state.gameId ?? null;
    }

    const phrase = this.engine.getCurrentPhrase(state, this.roomPhrases);
    if (!phrase) {
      this.ui.showToast("Phrase data missing. Please start a new room.");
      return;
    }

    clearInterval(this.finaleHandle);
    this.finaleHandle = undefined;
    this.finaleGameId = null;

    this.ui.showScreen("game");
    this.ui.renderRoundHeader(state.round, state.rounds || DEFAULT_ROUNDS, phrase);
    this.ui.showGameSubArea(state.phase);

    const key = `${state.gameId}:${state.round}:${state.phase}`;
    if (state.phase === "solve") {
      const mine = state.answers?.[this.repo.userId];
      const expired = this.engine.now() >= (state.deadline ?? 0);
      if (this.activeKey !== key) {
        this.ui.setAnswerInput(mine?.text || "");
      }
      this.ui.setAnswerLocked(
        !!mine || expired,
        mine ? "Answer locked in. Waiting for everyone…" : expired ? "Time's up!" : "",
        phrase.type === "creative",
      );
      this.ui.startCountdown(
        "solve",
        () => this.engine.getRemainingSeconds(state.deadline),
        () => {
          this.ui.setAnswerLocked(true, !this.latestState?.answers?.[this.repo!.userId] ? "Time's up!" : "Answer locked in. Waiting for everyone…", phrase.type === "creative");
          if (this.isHost) void this.checkPhaseComplete(state);
        },
      );
    } else if (state.phase === "vote") {
      const targets = this.engine.voteTargets(state, phrase);
      const order = state.voteOrder || targets.map(([id]) => id);
      const expired = this.engine.now() >= (state.voteDeadline ?? 0);
      this.ui.renderVoteList(
        order,
        state,
        phrase,
        this.repo.userId,
        expired,
        (p, a) => this.engine.eligibleAnswer(p, a),
        (pid) => void this.castVote(pid),
      );
      this.ui.startCountdown(
        "vote",
        () => this.engine.getRemainingSeconds(state.voteDeadline),
        () => {
          this.ui.disableVoteButtons();
          if (!this.latestState?.votes?.[this.repo!.userId]) {
            this.ui.setVoteStatus("Voting has closed.");
          }
          if (this.isHost) void this.checkPhaseComplete(state);
        },
      );
    } else if (state.phase === "results") {
      this.ui.stopCountdown();
      this.ui.renderRoundResults(state, phrase, this.engine.standings(state));
      this.ui.setResultsControls(this.isHost, state.round === state.rounds);
    }

    this.activeKey = key;
    if (this.isHost && (state.phase === "solve" || state.phase === "vote")) {
      void this.checkPhaseComplete(state);
    }
  }

  async submitAnswer(): Promise<void> {
    if (!this.repo || !this.room) return;
    const st = this.latestState;
    if (!st || st.phase !== "solve" || st.answers?.[this.repo.userId] || this.engine.now() >= (st.deadline ?? 0)) {
      return;
    }

    const text = this.ui.getAnswerInput().trim().slice(0, 120);
    if (!text) {
      this.ui.showToast("Write an answer first!");
      return;
    }

    const phrase = this.engine.getCurrentPhrase(st, this.roomPhrases);
    if (!phrase) return;

    const answer = this.engine.buildAnswer(text, this.myName, phrase);
    this.ui.setAnswerLocked(true, "Locking in…", phrase.type === "creative");

    try {
      const uid = this.repo.userId;
      const result = await this.repo.transactionState(this.room, (cur) => {
        if (!cur || !sameRound(cur, st) || cur.answers?.[uid] || this.engine.now() >= (cur.deadline ?? 0) || !cur.roster?.[uid]) {
          return undefined;
        }
        return { ...cur, answers: { ...(cur.answers || {}), [uid]: answer } };
      });
      if (result.committed) {
        this.ui.playSound("submit", this.sound);
        this.ui.showToast("Answer locked in!");
      } else if (sameRound(this.latestState, st) && !this.latestState?.answers?.[uid] && this.engine.now() < (st.deadline ?? 0)) {
        this.ui.setAnswerLocked(false, "", phrase.type === "creative");
      }
    } catch (e) {
      if (sameRound(this.latestState, st)) {
        this.ui.setAnswerLocked(false, "", phrase.type === "creative");
      }
      this.ui.showToast(e instanceof Error ? e.message : "Couldn't submit answer.");
    }
  }

  async castVote(targetPlayerId: string): Promise<void> {
    if (!this.repo || !this.room) return;
    const st = this.latestState;
    const phrase = this.engine.getCurrentPhrase(st, this.roomPhrases);
    const uid = this.repo.userId;
    if (
      !st ||
      st.phase !== "vote" ||
      !phrase ||
      targetPlayerId === uid ||
      st.votes?.[uid] ||
      !this.engine.eligibleAnswer(phrase, st.answers?.[targetPlayerId]) ||
      this.engine.now() >= (st.voteDeadline ?? 0)
    ) {
      return;
    }

    this.ui.disableVoteButtons();
    try {
      const result = await this.repo.transactionState(this.room, (cur) => {
        if (
          !cur ||
          !sameRound(cur, st) ||
          !cur.roster?.[uid] ||
          cur.votes?.[uid] ||
          this.engine.now() >= (cur.voteDeadline ?? 0) ||
          !this.engine.eligibleAnswer(phrase, cur.answers?.[targetPlayerId])
        ) {
          return undefined;
        }
        return { ...cur, votes: { ...(cur.votes || {}), [uid]: targetPlayerId } };
      });
      if (result.committed) {
        this.ui.playSound("vote", this.sound);
        this.ui.showToast("Vote locked!");
      } else if (sameRound(this.latestState, st)) {
        void this.renderState(this.latestState!);
      }
    } catch (e) {
      if (sameRound(this.latestState, st)) {
        void this.renderState(this.latestState!);
      }
      this.ui.showToast(e instanceof Error ? e.message : "Couldn't cast vote.");
    }
  }

  async checkPhaseComplete(observed: GameState): Promise<void> {
    if (
      !this.isHost ||
      this.phaseBusy ||
      !this.repo ||
      !this.room ||
      !sameRound(this.latestState, observed) ||
      (observed.phase !== "solve" && observed.phase !== "vote")
    ) {
      return;
    }

    const phrase = this.engine.getCurrentPhrase(observed, this.roomPhrases);
    if (!phrase) return;

    this.phaseBusy = true;
    try {
      const connected = this.playersCache;
      const st = this.latestState!;
      const ids = Object.keys(st.roster || {}).filter((id) => connected[id]);

      if (st.phase === "solve" && !(this.engine.now() >= (st.deadline ?? 0) || ids.every((id) => st.answers?.[id]))) {
        return;
      }
      if (
        st.phase === "vote" &&
        !(
          this.engine.now() >= (st.voteDeadline ?? 0) ||
          this.engine.votersWhoCanVote(st, phrase, connected).every((id) => st.votes?.[id])
        )
      ) {
        return;
      }

      const result = await this.repo.transactionState(this.room, (cur) => {
        if (!cur || !sameRound(cur, observed)) return undefined;
        if (cur.phase === "solve") {
          if (this.engine.now() < (cur.deadline ?? 0) && !ids.every((id) => cur.answers?.[id])) return undefined;
          const targets = this.engine.voteTargets(cur, phrase);
          if (targets.length && this.engine.votersWhoCanVote(cur, phrase, connected).length) {
            return this.engine.createVoteState(cur, phrase);
          }
          return this.engine.computeRound(cur, phrase);
        }
        if (
          this.engine.now() < (cur.voteDeadline ?? 0) &&
          !this.engine.votersWhoCanVote(cur, phrase, connected).every((id) => cur.votes?.[id])
        ) {
          return undefined;
        }
        return this.engine.computeRound(cur, phrase);
      });

      if (result.committed && result.value?.phase === "results") {
        this.ui.playSound("win", this.sound);
      }
    } catch (e) {
      console.error("Phase check failed", e);
    } finally {
      this.phaseBusy = false;
      const s = this.latestState;
      if (
        this.isHost &&
        s &&
        (s.phase === "solve" || s.phase === "vote") &&
        ((s.phase === "solve" ? s.deadline ?? 0 : s.voteDeadline ?? 0) <= this.engine.now() || !sameRound(s, observed))
      ) {
        setTimeout(() => void this.checkPhaseComplete(s), 100);
      }
    }
  }

  async nextRound(): Promise<void> {
    if (!this.isHost || !this.repo || !this.room) return;
    const st = this.latestState;
    if (st?.phase !== "results") return;

    this.ui.setNextRoundDisabled(true);
    try {
      await this.repo.transactionState(this.room, (cur) => {
        if (!cur || !sameRound(cur, st)) return undefined;
        return this.engine.createNextRoundState(cur);
      });
    } catch (e) {
      this.ui.showToast(e instanceof Error ? e.message : "Couldn't advance round.");
    } finally {
      this.ui.setNextRoundDisabled(false);
    }
  }

  private renderFinal(state: GameState): void {
    const gameId = state.gameId ?? null;
    if (this.finaleGameId !== gameId) {
      this.finaleGameId = gameId;
      this.finaleLocalSkip = false;
      this.lastFinaleIndex = -1;
    }

    clearInterval(this.finaleHandle);
    const tick = () => {
      if (this.latestState?.phase !== "final" || (this.latestState.gameId ?? null) !== gameId) {
        clearInterval(this.finaleHandle);
        this.finaleHandle = undefined;
        return;
      }

      const cur = this.latestState;
      const pos = this.engine.revealPosition(cur, this.engine.now());
      if (this.finaleLocalSkip || !pos.step) {
        clearInterval(this.finaleHandle);
        this.finaleHandle = undefined;
        this.ui.showLeaderboard(cur, this.engine.standings(cur), this.isHost);
        return;
      }

      const isNewStep = pos.index !== this.lastFinaleIndex;
      if (isNewStep) {
        this.lastFinaleIndex = pos.index;
        if (pos.step.champion) {
          this.ui.celebrate();
          this.ui.playSound("win", this.sound);
        } else {
          this.ui.playSound("vote", this.sound);
        }
      }
      this.ui.renderFinaleStep(pos.step, pos.index, pos.steps.length, pos.progress, this.isHost, isNewStep);
    };

    this.finaleHandle = setInterval(tick, 150);
    tick();
  }

  viewLeaderboardNow(): void {
    this.finaleLocalSkip = true;
    if (this.latestState?.phase === "final") {
      clearInterval(this.finaleHandle);
      this.finaleHandle = undefined;
      this.ui.showLeaderboard(this.latestState, this.engine.standings(this.latestState), this.isHost);
    }
  }

  async advanceFinale(): Promise<void> {
    if (!this.isHost || !this.repo || !this.room || this.latestState?.phase !== "final") return;
    const st = this.latestState;
    const current = this.engine.revealPosition(st, this.engine.now());
    if (!current.step) return;

    await this.repo.transactionState(this.room, (cur) => {
      if (!cur || !sameRound(cur, st) || cur.finaleStartedAt !== st.finaleStartedAt) return undefined;
      const pos = this.engine.revealPosition(cur, this.engine.now());
      if (pos.index !== current.index || !pos.step) return undefined;
      return { ...cur, finaleStartedAt: this.engine.now() - (pos.start + pos.step.ms + 10) };
    });
  }

  async rematch(): Promise<void> {
    if (!this.isHost || !this.repo || !this.room || this.latestState?.phase !== "final") return;
    const settings = (await this.repo.getSettings(this.room)) || {
      rounds: DEFAULT_ROUNDS,
      category: "All",
      sound: true,
    };
    const previousIds = Array.isArray(this.latestState.order) ? this.latestState.order : [];
    await this.newGame(settings, previousIds);
  }

  async leave(): Promise<void> {
    this.stopTimers();
    this.renderGeneration++;
    this.activeKey = "";
    this.latestState = null;

    if (this.repo && this.room) {
      this.clearListeners();
      try {
        await this.repo.cancelDisconnect(this.room);
        await this.repo.leaveRoom(this.room);
      } catch (e) {
        console.error(e);
      }
    } else {
      this.clearListeners();
    }

    this.room = null;
    this.isHost = false;
    this.playersCache = {};
    this.roomPhrases = {};
    this.loadedGameId = null;
    this.localCustom = [];
    this.ui.showScreen("join");
  }
}
