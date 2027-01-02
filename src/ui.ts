import { CORRECT_BONUS, SOLVE_DURATION_SECONDS, VOTE_BONUS, type FinaleStep, type StandingEntry } from "./game/engine";
import { CATEGORY_LABELS } from "./phrases";
import type { GameState, Phrase, Player, RoomSettings, ScreenId, SoundKind } from "./types";
import { confetti, makeInitials, ordinal, soundFx } from "./utils";

export interface UIHandlers {
  onShowRules: () => void;
  onBackFromRules: () => void;
  onCreateRoom: () => void;
  onJoinRoom: () => void;
  onStartGame: () => void;
  onSubmitAnswer: () => void;
  onNextRound: () => void;
  onLeave: () => void;
  onCopyCode: () => void;
  onAddCustom: () => void;
  onRematch: () => void;
  onNewRoom: () => void;
  onAdvanceFinale: () => void;
  onViewLeaderboard: () => void;
}

export interface CustomPhraseInput {
  answer: string;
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
  renderRoundHeader(round: number, totalRounds: number, phrase: Phrase): void;
  showGameSubArea(area: "solve" | "vote" | "results"): void;
  getAnswerInput(): string;
  setAnswerInput(value: string): void;
  setAnswerLocked(locked: boolean, message: string, isCreative?: boolean): void;
  setSolveStatus(message: string): void;
  renderVoteList(
    orderedIds: string[],
    state: GameState,
    phrase: Phrase,
    currentUserId: string,
    votingExpired: boolean,
    isEligible: (phrase: Phrase, answer: NonNullable<GameState["answers"]>[string] | undefined) => boolean,
    onVote: (playerId: string) => void,
  ): void;
  disableVoteButtons(): void;
  setVoteStatus(message: string): void;
  renderRoundResults(state: GameState, phrase: Phrase, standings: StandingEntry[]): void;
  setResultsControls(isHost: boolean, isFinalRound: boolean): void;
  setNextRoundDisabled(disabled: boolean): void;
  renderFinaleStep(
    step: FinaleStep,
    index: number,
    totalSteps: number,
    progress: number,
    isHost: boolean,
    isNewStep: boolean,
  ): void;
  showLeaderboard(state: GameState, entries: StandingEntry[], isHost: boolean): void;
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

const SCREENS: readonly ScreenId[] = ["join", "rules", "lobby", "game", "final"];

function asList<T>(value: T[] | Record<string, T> | null | undefined): T[] {
  if (!value) return [];
  return Array.isArray(value) ? value.filter((x) => x != null) : Object.values(value).filter((x) => x != null);
}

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

  private makeEl(tag: string, className = "", text?: string): HTMLElement {
    const node = this.doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  bindHandlers(handlers: UIHandlers): void {
    this.el("showRules").onclick = handlers.onShowRules;
    this.el("backFromRules").onclick = handlers.onBackFromRules;
    this.el("createBtn").onclick = handlers.onCreateRoom;
    this.el("joinBtn").onclick = handlers.onJoinRoom;
    this.el("start").onclick = handlers.onStartGame;
    this.el("submit").onclick = handlers.onSubmitAnswer;
    this.el("next").onclick = handlers.onNextRound;
    this.el("leave").onclick = handlers.onLeave;
    this.el("copyCode").onclick = handlers.onCopyCode;
    this.el("addCustom").onclick = handlers.onAddCustom;
    this.el("rematch").onclick = handlers.onRematch;
    this.el("newRoom").onclick = handlers.onNewRoom;
    this.el("advanceFinale").onclick = handlers.onAdvanceFinale;
    this.el("viewLeaderboard").onclick = handlers.onViewLeaderboard;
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
    list.replaceChildren();

    entries.forEach(([id, player]) => {
      const li = this.makeEl("li");
      const left = this.makeEl("span", "", player.name + (id === currentUserId ? " (you)" : ""));
      const right = this.makeEl("span", "hosttag", player.isHost ? "HOST ★" : "");
      li.append(left, right);
      list.append(li);
    });

    this.el("hostSettings").classList.toggle("hidden", !isHost);
    this.el("lobbyMessage").textContent =
      entries.length < 2
        ? "Invite at least one more player."
        : isHost
          ? "Everyone's in. Start when ready."
          : "Waiting for the host to start…";
    this.el<HTMLButtonElement>("start").disabled = entries.length < 2;
  }

  renderRoundHeader(round: number, totalRounds: number, phrase: Phrase): void {
    const creative = phrase.type === "creative";
    this.el("roundNo").textContent = String(round);
    this.el("roundTotal").textContent = String(totalRounds);
    this.el("game").classList.toggle("creative", creative);
    this.el("category").textContent = creative
      ? "WRONG ANSWERS ONLY"
      : CATEGORY_LABELS[phrase.category] || phrase.category;
    this.el("roundBadge").textContent = creative ? "NO RIGHT ANSWER" : "REGULAR ROUND";

    const diffEl = this.el("difficulty");
    diffEl.textContent = creative
      ? `${SOLVE_DURATION_SECONDS} seconds • make it hilarious`
      : `${phrase.difficulty || "Medium"} • ${SOLVE_DURATION_SECONDS} seconds`;
    diffEl.dataset.level = creative ? "" : phrase.difficulty || "Medium";

    this.el("creativePrompt").classList.toggle("hidden", !creative);
    this.el("scenario").textContent = creative ? phrase.scenario || "" : "";
    this.el("clue").textContent = creative ? phrase.initials : makeInitials(phrase.answer || "");
  }

  showGameSubArea(area: "solve" | "vote" | "results"): void {
    this.el("solveArea").classList.toggle("hidden", area !== "solve");
    this.el("voteArea").classList.toggle("hidden", area !== "vote");
    this.el("resultsArea").classList.toggle("hidden", area !== "results");
  }

  getAnswerInput(): string {
    return this.el<HTMLTextAreaElement>("answer").value;
  }

  setAnswerInput(value: string): void {
    this.el<HTMLTextAreaElement>("answer").value = value;
  }

  setAnswerLocked(locked: boolean, message: string, isCreative = false): void {
    const input = this.el<HTMLTextAreaElement>("answer");
    const submit = this.el<HTMLButtonElement>("submit");
    input.disabled = locked;
    submit.disabled = locked;
    input.placeholder = isCreative
      ? "Write a funny response that fits the letters…"
      : "Type the phrase — or a funny wrong answer…";
    submit.textContent = isCreative ? "Lock in my creative answer" : "Lock in my answer";
    this.el("solveMessage").textContent = message;
  }

  setSolveStatus(message: string): void {
    this.el("solveMessage").textContent = message;
  }

  renderVoteList(
    orderedIds: string[],
    state: GameState,
    phrase: Phrase,
    currentUserId: string,
    votingExpired: boolean,
    isEligible: (phrase: Phrase, answer: NonNullable<GameState["answers"]>[string] | undefined) => boolean,
    onVote: (playerId: string) => void,
  ): void {
    const voteList = this.el("voteList");
    const mine = state.votes?.[currentUserId];
    voteList.replaceChildren();

    let canVote = false;
    orderedIds.forEach((pid) => {
      const answer = state.answers?.[pid];
      if (!answer || !isEligible(phrase, answer)) return;
      if (pid !== currentUserId) canVote = true;

      const row = this.makeEl("div", "answer");
      row.append(this.makeEl("strong", "", answer.text));

      if (mine === pid) {
        row.append(this.makeEl("span", "pill", "YOUR VOTE"));
      } else if (pid === currentUserId) {
        row.append(this.makeEl("span", "tiny", "Your answer"));
      } else if (!mine) {
        const btn = this.makeEl("button", "", "Vote") as HTMLButtonElement;
        btn.disabled = votingExpired;
        btn.onclick = () => onVote(pid);
        row.append(btn);
      }
      voteList.append(row);
    });

    this.el("voteMessage").textContent = mine
      ? "Vote recorded. The reveal is coming…"
      : !canVote
        ? "No other eligible answer to vote for. Waiting for the reveal…"
        : "Pick your favorite. Your own answer is off-limits.";
  }

  disableVoteButtons(): void {
    this.el("voteList")
      .querySelectorAll("button")
      .forEach((b) => {
        b.disabled = true;
      });
  }

  setVoteStatus(message: string): void {
    this.el("voteMessage").textContent = message;
  }

  renderRoundResults(state: GameState, phrase: Phrase, standings: StandingEntry[]): void {
    const root = this.el("roundResults");
    root.replaceChildren();

    const reveal = this.makeEl("div", "answer-reveal");
    if (phrase.type === "creative") {
      reveal.append(
        this.makeEl("strong", "", "WRONG ANSWERS ONLY"),
        this.makeEl("div", "", "No correct answer — creativity was the goal!"),
      );
    } else {
      reveal.append(
        this.makeEl("strong", "", "THE CORRECT ANSWER"),
        this.makeEl("div", "correct-phrase", phrase.answer || ""),
      );
    }
    root.append(reveal);

    const correct = asList(state.lastCorrect);
    const ranked = asList(state.lastRanked);

    if (correct.length) {
      root.append(this.makeEl("h3", "", "Correct answers · +100 each"));
      correct.forEach((id) => {
        const line = this.makeEl("div", "scoreline");
        line.append(this.makeEl("span", "", state.roster?.[id]?.name || "Player"), this.makeEl("strong", "", "+100"));
        root.append(line);
      });
    }

    if (ranked.length) {
      root.append(this.makeEl("h3", "", "Funniest answers"));
      ranked.forEach((r) => {
        const answer = state.lastAnswers?.[r.id];
        const line = this.makeEl("div", "scoreline");
        const medal = r.place === 1 ? "🥇 " : r.place === 2 ? "🥈 " : r.place === 3 ? "🥉 " : "";
        const label = `${medal}${ordinal(r.place)} · ${state.roster?.[r.id]?.name || "Player"}: “${answer?.text || ""}” · ${r.count}${r.count === 1 ? " vote" : " votes"}`;
        line.append(this.makeEl("span", "", label), this.makeEl("strong", "", r.points ? `+${r.points}` : "0"));
        root.append(line);
      });
    }

    if (!correct.length && !ranked.length) {
      root.append(this.makeEl("p", "center hint", "No points awarded this round."));
    }

    root.append(this.makeEl("h3", "", "Current standings"));
    standings.forEach((p) => {
      const line = this.makeEl("div", "scoreline");
      line.append(this.makeEl("span", "", `${ordinal(p.rank)} · ${p.name}`), this.makeEl("strong", "", `${p.score} pts`));
      root.append(line);
    });
  }

  setResultsControls(isHost: boolean, isFinalRound: boolean): void {
    const nextBtn = this.el<HTMLButtonElement>("next");
    nextBtn.classList.toggle("hidden", !isHost);
    nextBtn.textContent = isFinalRound ? "Start the final reveal" : "Next round";
    this.el("waitingNext").textContent = isHost
      ? "Ready? Advance when everyone has seen the recap."
      : "Waiting for the host…";
  }

  setNextRoundDisabled(disabled: boolean): void {
    this.el<HTMLButtonElement>("next").disabled = disabled;
  }

  renderFinaleStep(
    step: FinaleStep,
    index: number,
    totalSteps: number,
    progress: number,
    isHost: boolean,
    isNewStep: boolean,
  ): void {
    this.el("leaderboard").classList.add("hidden");
    this.el("finale").classList.remove("hidden");

    if (isNewStep) {
      this.el("finaleStage").textContent = step.stage;
      this.el("finaleIcon").textContent = step.icon;
      this.el("finaleTitle").textContent = step.title;
      this.el("finaleName").textContent = step.name;
      this.el("finalePoints").textContent = step.points;
      this.el("finaleDetail").textContent = step.detail;
      const card = this.el("finaleCard");
      card.classList.remove("reveal");
      void card.offsetWidth;
      card.classList.add("reveal");
      card.classList.toggle("champion-card", !!step.champion);
    }

    this.el("finaleBar").style.width = `${progress * 100}%`;
    this.el("finaleProgress").textContent = `Reveal ${index + 1} of ${totalSteps}`;
    const advBtn = this.el<HTMLButtonElement>("advanceFinale");
    advBtn.classList.toggle("hidden", !isHost);
    advBtn.textContent = index === totalSteps - 1 ? "Show final leaderboard" : "Next reveal";
  }

  showLeaderboard(state: GameState, entries: StandingEntry[], isHost: boolean): void {
    this.el("finale").classList.add("hidden");
    this.el("leaderboard").classList.remove("hidden");

    const champs = entries.filter((p) => p.rank === 1);
    this.el("champion").textContent = champs.length
      ? `🏆 ${champs.map((p) => p.name).join(" & ")}${champs.length > 1 ? " share the win!" : " wins!"}`
      : "🏆 Game over!";

    const finalScores = this.el("finalScores");
    finalScores.replaceChildren();
    entries.forEach((p) => {
      const row = this.makeEl("div", "scoreline");
      const left = this.makeEl("div");
      left.append(
        this.makeEl("span", "", `${ordinal(p.rank)} · ${p.name}`),
        this.makeEl("div", "tiny", `${Number(state.baseScores?.[p.id]) || 0} round pts + ${p.bonus} bonus`),
      );
      row.append(left, this.makeEl("strong", "", `${p.score} pts`));
      finalScores.append(row);
    });

    const awardsEl = this.el("awards");
    awardsEl.replaceChildren(this.makeEl("h3", "center", "Bonus awards"));
    const defs: ["votes" | "correct", string, number][] = [
      ["votes", "🎭 Crowd favorite", VOTE_BONUS],
      ["correct", "🎯 Most correct answers", CORRECT_BONUS],
    ];
    defs.forEach(([key, label, points]) => {
      const ids = asList(state.finalBonus?.[key]);
      if (ids.length) {
        awardsEl.append(
          this.makeEl(
            "p",
            "bonusline",
            `${label}: ${ids.map((id) => state.roster?.[id]?.name || "Player").join(", ")} · +${points} each`,
          ),
        );
      } else {
        awardsEl.append(this.makeEl("p", "hint center", `${label}: no award`));
      }
    });

    this.el("rematch").classList.toggle("hidden", !isHost);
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
        this.el("timeBar").style.width = `${(Math.min(1, left / SOLVE_DURATION_SECONDS)) * 100}%`;
      } else {
        this.el("voteClock").textContent = `Voting closes in ${left}s`;
      }
      if (left <= 0) {
        this.stopCountdown();
        onExpire();
      }
    };
    tick();
    this.timerHandle = window.setInterval(tick, 200);
  }

  stopCountdown(): void {
    clearInterval(this.timerHandle);
    this.timerHandle = undefined;
  }

  promptCustomPhrase(): CustomPhraseInput | null {
    const answer = prompt("Enter the full phrase or answer:")?.trim().slice(0, 120);
    if (!answer) return null;
    const choice = prompt("Category? Movie, Song, Quote, Bible, Sports or General", "General");
    if (choice === null) return null;
    const category =
      Object.keys(CATEGORY_LABELS).find((c) => c.toLowerCase() === choice.trim().toLowerCase()) || "General";
    return { answer, category };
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
