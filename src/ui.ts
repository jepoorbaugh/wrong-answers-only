import type { Award, LeaderboardEntry } from "./game/engine";
import type { Answer, GameState, Phrase, Player, RoomSettings, ScreenId, SoundKind } from "./types";
import { confetti, soundFx } from "./utils";

export interface UIHandlers {
  onCreateRoom: () => void;
  onJoinRoom: () => void;
  onStartGame: () => void;
  onSubmitAnswer: () => void;
  onSkipVote: () => void;
  onNextRound: () => void;
  onLeave: () => void;
  onCopyCode: () => void;
  onAddCustom: () => void;
  onRematch: () => void;
  onNewRoom: () => void;
}

export interface CustomPhraseInput {
  answer: string;
  initials: string;
  category: string;
}

export interface GameView {
  bindHandlers(handlers: UIHandlers): void;
  showScreen(id: ScreenId): void;
  showToast(message: string): void;
  setConnectionStatus(status: string): void;
  getPlayerName(): string;
  getRoomCodeInput(): string;
  setRoomDisplay(roomCode: string): void;
  getRoomSettings(): RoomSettings;
  renderPlayers(players: Record<string, Player>, currentUserId: string | undefined, isHost: boolean): void;
  renderRoundHeader(round: number, totalRounds: number, phrase: Phrase, isDoubleRound: boolean): void;
  showGameSubArea(area: "solve" | "vote" | "results"): void;
  getAnswerInput(): string;
  clearAnswerInput(): void;
  setAnswerLocked(locked: boolean, message: string): void;
  renderVoteList(
    entries: [string, Answer][],
    currentUserId: string,
    myVote: string | undefined,
    onVote: (playerId: string) => void,
  ): void;
  renderRoundResults(state: GameState, phrase: Phrase): void;
  setResultsControls(isHost: boolean): void;
  renderFinal(entries: LeaderboardEntry[], awards: Award[]): void;
  startCountdown(
    phase: "solve" | "vote",
    getRemainingSeconds: () => number,
    onExpire: () => void,
  ): void;
  stopCountdown(): void;
  promptCustomPhrase(): CustomPhraseInput | null;
  copyToClipboard(text: string): Promise<boolean>;
  playSound(kind: SoundKind, enabled: boolean): void;
  celebrate(): void;
}

export interface GameUIOptions {
  doc?: Document;
  playSoundFn?: (kind: SoundKind, enabled: boolean) => void;
  celebrateFn?: () => void;
}

const SCREENS: readonly ScreenId[] = ["join", "lobby", "game", "final"];

export class UI implements GameView {
  private readonly doc: Document;
  private readonly playSoundFn: (kind: SoundKind, enabled: boolean) => void;
  private readonly celebrateFn: () => void;
  private timerHandle: number | undefined;
  private toastHandle: number | undefined;

  constructor(options: GameUIOptions = {}) {
    this.doc = options.doc ?? document;
    this.playSoundFn = options.playSoundFn ?? soundFx;
    this.celebrateFn = options.celebrateFn ?? confetti;
  }

  private el<T extends HTMLElement = HTMLElement>(id: string): T {
    const element = this.doc.getElementById(id);
    if (!element) {
      throw new Error(`Missing element #${id}`);
    }
    return element as T;
  }

  bindHandlers(handlers: UIHandlers): void {
    this.el("createBtn").onclick = handlers.onCreateRoom;
    this.el("joinBtn").onclick = handlers.onJoinRoom;
    this.el("start").onclick = handlers.onStartGame;
    this.el("submit").onclick = handlers.onSubmitAnswer;
    this.el("skipVote").onclick = handlers.onSkipVote;
    this.el("next").onclick = handlers.onNextRound;
    this.el("leave").onclick = handlers.onLeave;
    this.el("copyCode").onclick = handlers.onCopyCode;
    this.el("addCustom").onclick = handlers.onAddCustom;
    this.el("rematch").onclick = handlers.onRematch;
    this.el("newRoom").onclick = handlers.onNewRoom;
  }

  showScreen(id: ScreenId): void {
    SCREENS.forEach((screenId) => this.el(screenId).classList.toggle("hidden", screenId !== id));
  }

  showToast(message: string): void {
    const toast = this.el("toast");
    toast.textContent = message;
    toast.classList.remove("hidden");
    clearTimeout(this.toastHandle);
    this.toastHandle = window.setTimeout(() => toast.classList.add("hidden"), 2600);
  }

  setConnectionStatus(status: string): void {
    this.el("connection").textContent = status;
  }

  getPlayerName(): string {
    return this.el<HTMLInputElement>("name").value;
  }

  getRoomCodeInput(): string {
    return this.el<HTMLInputElement>("roomCode").value;
  }

  setRoomDisplay(roomCode: string): void {
    this.el("roomDisplay").textContent = roomCode;
    this.el<HTMLInputElement>("roomCode").value = roomCode;
  }

  getRoomSettings(): RoomSettings {
    return {
      rounds: Number(this.el<HTMLSelectElement>("rounds").value) || 7,
      category: this.el<HTMLSelectElement>("categoryPick").value,
      sound: this.el<HTMLInputElement>("soundOn").checked,
    };
  }

  renderPlayers(players: Record<string, Player>, currentUserId: string | undefined, isHost: boolean): void {
    const entries = Object.entries(players);
    this.el("playerCount").textContent = String(entries.length);
    const list = this.el("playerList");
    list.innerHTML = "";

    entries.forEach(([id, player]) => {
      const li = this.doc.createElement("li");
      const left = this.doc.createElement("span");
      const right = this.doc.createElement("span");
      left.textContent = player.name + (id === currentUserId ? " (you)" : "");
      right.innerHTML = player.isHost ? '<span class="hosttag">HOST ★</span>' : "";
      li.append(left, right);
      list.append(li);
    });

    this.el("hostSettings").classList.toggle("hidden", !isHost);
    this.el("lobbyMessage").textContent =
      entries.length < 2 ? "Invite at least one more player." : "Everyone's in. Host can start when ready.";
    this.el<HTMLButtonElement>("start").disabled = entries.length < 2;
  }

  renderRoundHeader(round: number, totalRounds: number, phrase: Phrase, isDoubleRound: boolean): void {
    this.el("roundNo").textContent = String(round);
    this.el("roundTotal").textContent = String(totalRounds);
    this.el("category").textContent = phrase.category.toUpperCase();
    this.el("clue").textContent = phrase.initials;
    this.el("roundBadge").textContent = isDoubleRound ? "⚡ DOUBLE POINTS ROUND" : `ROUND ${round}`;
  }

  showGameSubArea(area: "solve" | "vote" | "results"): void {
    this.el("solveArea").classList.toggle("hidden", area !== "solve");
    this.el("voteArea").classList.toggle("hidden", area !== "vote");
    this.el("resultsArea").classList.toggle("hidden", area !== "results");
  }

  getAnswerInput(): string {
    return this.el<HTMLTextAreaElement>("answer").value;
  }

  clearAnswerInput(): void {
    this.el<HTMLTextAreaElement>("answer").value = "";
  }

  setAnswerLocked(locked: boolean, message: string): void {
    this.el<HTMLTextAreaElement>("answer").disabled = locked;
    this.el<HTMLButtonElement>("submit").disabled = locked;
    this.el("solveMessage").textContent = message;
  }

  renderVoteList(
    entries: [string, Answer][],
    currentUserId: string,
    myVote: string | undefined,
    onVote: (playerId: string) => void,
  ): void {
    const voteList = this.el("voteList");
    voteList.innerHTML = "";

    entries.forEach(([playerId, answer]) => {
      const row = this.doc.createElement("div");
      const txt = this.doc.createElement("strong");
      row.className = "answer";
      txt.textContent = answer.text;
      row.append(txt);

      if (!myVote && playerId !== currentUserId) {
        const btn = this.doc.createElement("button");
        btn.textContent = "Vote";
        btn.onclick = () => onVote(playerId);
        btn.style.width = "auto";
        row.append(btn);
      } else if (myVote === playerId) {
        const badge = this.doc.createElement("span");
        badge.className = "pill";
        badge.textContent = "YOUR VOTE";
        row.append(badge);
      } else if (playerId === currentUserId) {
        const badge = this.doc.createElement("span");
        badge.className = "tiny";
        badge.textContent = "Your answer";
        row.append(badge);
      }
      voteList.append(row);
    });

    this.el("voteMessage").textContent = myVote
      ? "Vote recorded. The reveal is coming…"
      : "Pick your favorite. Your own answer is off-limits.";
    this.el<HTMLButtonElement>("skipVote").disabled = !!myVote;
  }

  renderRoundResults(state: GameState, phrase: Phrase): void {
    const root = this.el("roundResults");
    root.innerHTML = "";

    const summary = this.doc.createElement("p");
    summary.className = "center hint";
    summary.textContent = `The phrase was: ${phrase.answer}`;
    root.append(summary);

    const correct = state.lastCorrect || [];
    const multiplier = state.lastMultiplier || 1;
    correct.forEach((id, i) => {
      const answer = state.lastAnswers?.[id];
      const line = this.doc.createElement("div");
      line.className = "scoreline";
      const pts = (100 + (i === 0 ? 50 : i === 1 ? 25 : 0)) * multiplier;
      line.textContent = `${answer?.name || "Player"} got it! +${pts}`;
      root.append(line);
    });

    (state.lastRanked || []).slice(0, 3).forEach(([id, votes], i) => {
      const answer = state.lastAnswers?.[id];
      const line = this.doc.createElement("div");
      line.className = "scoreline";
      line.textContent = `${["🥇", "🥈", "🥉"][i]} ${answer?.name || "Player"} — "${answer?.text || ""}" (${votes} votes)`;
      const pts = [50, 25, 10][i] * multiplier;
      const strong = this.doc.createElement("strong");
      strong.textContent = `+${pts}`;
      line.append(strong);
      root.append(line);
    });

    if (!correct.length && !state.lastRanked?.length) {
      const empty = this.doc.createElement("p");
      empty.className = "center hint";
      empty.textContent = "A round of glorious chaos. No points this time.";
      root.append(empty);
    }
  }

  setResultsControls(isHost: boolean): void {
    this.el("next").classList.toggle("hidden", !isHost);
    this.el("waitingNext").textContent = isHost ? "Ready? Start the next round." : "Waiting for the host…";
  }

  renderFinal(entries: LeaderboardEntry[], awards: Award[]): void {
    this.el("champion").textContent = entries.length ? `🏆 ${entries[0].name} wins!` : "🏆 Game over!";
    const finalScores = this.el("finalScores");
    finalScores.innerHTML = "";

    entries.forEach((player, i) => {
      const row = this.doc.createElement("div");
      row.className = "scoreline";
      const name = this.doc.createElement("span");
      const score = this.doc.createElement("strong");
      name.textContent = `${["🥇", "🥈", "🥉"][i] || `${i + 1}.`} ${player.name}`;
      score.textContent = `${player.score} pts`;
      row.append(name, score);
      finalScores.append(row);
    });

    const awardsEl = this.el("awards");
    awardsEl.innerHTML = "<h3 class='center'>Bonus bragging rights</h3>";
    awards.forEach((award) => {
      const line = this.doc.createElement("p");
      line.className = "hint center";
      line.textContent = `${award.label}: ${award.winnerName} (${award.value})`;
      awardsEl.append(line);
    });
  }

  startCountdown(
    phase: "solve" | "vote",
    getRemainingSeconds: () => number,
    onExpire: () => void,
  ): void {
    this.stopCountdown();
    const tick = () => {
      const left = getRemainingSeconds();
      if (phase === "solve") {
        const timerEl = this.el("timer");
        timerEl.textContent = String(left);
        timerEl.classList.toggle("urgent", left <= 8);
        this.el("timeBar").style.width = `${(left / 30) * 100}%`;
      } else {
        this.el("voteClock").textContent = `Voting closes in ${left}s`;
      }
      if (left <= 0) {
        this.stopCountdown();
        onExpire();
      }
    };
    tick();
    this.timerHandle = window.setInterval(tick, 250);
  }

  stopCountdown(): void {
    clearInterval(this.timerHandle);
    this.timerHandle = undefined;
  }

  promptCustomPhrase(): CustomPhraseInput | null {
    const answer = prompt("Enter the full famous phrase or answer:");
    if (!answer?.trim()) return null;
    const initials = prompt("Enter the initials clue (example: I. L. Y.):");
    if (!initials?.trim()) return null;
    const category = prompt("Category? Movie, Song, Quote, Bible, Sports or General", "General") || "General";
    return { answer, initials, category };
  }

  async copyToClipboard(text: string): Promise<boolean> {
    if (!navigator.clipboard) return false;
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  playSound(kind: SoundKind, enabled: boolean): void {
    this.playSoundFn(kind, enabled);
  }

  celebrate(): void {
    this.celebrateFn();
  }
}
