// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UI } from "./ui";
import type { Answer, GameState, Phrase } from "./types";

const FIXTURE_HTML = `
  <section id="join"></section>
  <section id="lobby" class="hidden">
    <div id="roomDisplay"></div>
    <input id="roomCode" />
    <span id="playerCount"></span>
    <ul id="playerList"></ul>
    <div id="hostSettings" class="hidden">
      <select id="rounds"><option value="5">5</option><option value="7" selected>7</option></select>
      <select id="categoryPick"><option value="All" selected>All</option><option value="Movie">Movie</option></select>
      <input id="soundOn" type="checkbox" checked />
      <button id="start"></button>
    </div>
    <p id="lobbyMessage"></p>
  </section>
  <section id="game" class="hidden">
    <span id="roundNo"></span>
    <span id="roundTotal"></span>
    <div id="category"></div>
    <div id="clue"></div>
    <span id="roundBadge"></span>
    <div id="solveArea">
      <div id="timer"></div>
      <div id="timeBar"></div>
      <textarea id="answer"></textarea>
      <button id="submit"></button>
      <p id="solveMessage"></p>
    </div>
    <div id="voteArea" class="hidden">
      <div id="voteList"></div>
      <p id="voteMessage"></p>
      <button id="skipVote"></button>
      <div id="voteClock"></div>
    </div>
    <div id="resultsArea" class="hidden">
      <div id="roundResults"></div>
      <button id="next"></button>
      <p id="waitingNext"></p>
    </div>
  </section>
  <section id="final" class="hidden">
    <div id="champion"></div>
    <div id="finalScores"></div>
    <div id="awards"></div>
  </section>
  <div id="toast" class="hidden"></div>
`;

describe("UI", () => {
  let ui: UI;

  beforeEach(() => {
    document.body.innerHTML = FIXTURE_HTML;
    ui = new UI({ doc: document, playSoundFn: vi.fn(), celebrateFn: vi.fn() });
  });

  afterEach(() => {
    ui.stopCountdown();
    vi.useRealTimers();
  });

  it("shows only the active screen", () => {
    ui.showScreen("lobby");
    expect(document.getElementById("join")!.classList.contains("hidden")).toBe(true);
    expect(document.getElementById("lobby")!.classList.contains("hidden")).toBe(false);
    expect(document.getElementById("game")!.classList.contains("hidden")).toBe(true);
    expect(document.getElementById("final")!.classList.contains("hidden")).toBe(true);
  });

  it("shows only the active game sub-area", () => {
    ui.showGameSubArea("vote");
    expect(document.getElementById("solveArea")!.classList.contains("hidden")).toBe(true);
    expect(document.getElementById("voteArea")!.classList.contains("hidden")).toBe(false);
    expect(document.getElementById("resultsArea")!.classList.contains("hidden")).toBe(true);
  });

  it("renders players with (you), HOST badge, host settings visibility, and start button state", () => {
    ui.renderPlayers({ u1: { name: "Alice", isHost: true, joinedAt: 1 } }, "u1", true);

    expect(document.getElementById("playerCount")!.textContent).toBe("1");
    const items = document.querySelectorAll("#playerList li");
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toContain("Alice (you)");
    expect(items[0].innerHTML).toContain("HOST ★");
    expect(document.getElementById("hostSettings")!.classList.contains("hidden")).toBe(false);
    expect((document.getElementById("start") as HTMLButtonElement).disabled).toBe(true);

    ui.renderPlayers(
      {
        u1: { name: "Alice", isHost: true, joinedAt: 1 },
        u2: { name: "Bob", isHost: false, joinedAt: 2 },
      },
      "u2",
      false,
    );
    expect(document.getElementById("hostSettings")!.classList.contains("hidden")).toBe(true);
    expect((document.getElementById("start") as HTMLButtonElement).disabled).toBe(false);
  });

  it("renders vote list rules before and after voting", () => {
    const entries: [string, Answer][] = [
      ["u1", { text: "My answer", isCorrect: false, name: "Alice", submittedAt: 1 }],
      ["u2", { text: "Other answer", isCorrect: false, name: "Bob", submittedAt: 2 }],
    ];
    const onVote = vi.fn();

    ui.renderVoteList(entries, "u1", undefined, onVote);
    const buttons = document.querySelectorAll<HTMLButtonElement>("#voteList button");
    expect(buttons).toHaveLength(1);
    expect(document.getElementById("voteList")!.textContent).toContain("Your answer");
    expect((document.getElementById("skipVote") as HTMLButtonElement).disabled).toBe(false);
    buttons[0].click();
    expect(onVote).toHaveBeenCalledWith("u2");

    ui.renderVoteList(entries, "u1", "u2", onVote);
    expect(document.querySelectorAll("#voteList button")).toHaveLength(0);
    expect(document.getElementById("voteList")!.textContent).toContain("YOUR VOTE");
    expect((document.getElementById("skipVote") as HTMLButtonElement).disabled).toBe(true);
  });

  it("renders round results with correct points, top 3 voted answers, and empty-round message", () => {
    const phrase: Phrase = { id: "p1", category: "Movie", initials: "I. B. B.", answer: "I'll be back" };
    const state: GameState = {
      phase: "results",
      round: 1,
      lastCorrect: ["u1"],
      lastRanked: [["u2", 2]],
      lastMultiplier: 2,
      lastAnswers: {
        u1: { text: "I'll be back", isCorrect: true, name: "Alice", submittedAt: 1 },
        u2: { text: "I baked beans", isCorrect: false, name: "Bob", submittedAt: 2 },
      },
    };

    ui.renderRoundResults(state, phrase);
    const text = document.getElementById("roundResults")!.textContent!;
    expect(text).toContain("The phrase was: I'll be back");
    expect(text).toContain("Alice got it! +300");
    expect(text).toContain("Bob");
    expect(text).toContain("+100");

    ui.renderRoundResults({ phase: "results", round: 1, lastCorrect: [], lastRanked: [] }, phrase);
    expect(document.getElementById("roundResults")!.textContent).toContain("A round of glorious chaos");
  });

  it("renders final champion, sorted leaderboard, and awards", () => {
    ui.renderFinal(
      [
        { id: "u2", name: "Bob", score: 200 },
        { id: "u1", name: "Alice", score: 100 },
      ],
      [{ label: "Crowd Favorite", winnerName: "Bob", value: 3 }],
    );

    expect(document.getElementById("champion")!.textContent).toContain("Bob wins!");
    const rows = document.querySelectorAll("#finalScores .scoreline");
    expect(rows[0].textContent).toContain("Bob");
    expect(rows[0].textContent).toContain("200 pts");
    expect(document.getElementById("awards")!.textContent).toContain("Crowd Favorite: Bob (3)");
  });

  it("runs countdown updates, toggles urgent class at <= 8s, and fires onExpire once at 0", () => {
    vi.useFakeTimers();
    let remaining = 10;
    const onExpire = vi.fn();

    ui.startCountdown("solve", () => remaining, onExpire);
    expect(document.getElementById("timer")!.textContent).toBe("10");
    expect(document.getElementById("timer")!.classList.contains("urgent")).toBe(false);

    remaining = 8;
    vi.advanceTimersByTime(250);
    expect(document.getElementById("timer")!.classList.contains("urgent")).toBe(true);
    expect(document.getElementById("timeBar")!.style.width).toBe(`${(8 / 30) * 100}%`);

    remaining = 0;
    vi.advanceTimersByTime(250);
    expect(onExpire).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1000);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it("locks and unlocks answer input and reads room settings", () => {
    ui.setAnswerLocked(true, "Locked!");
    expect((document.getElementById("answer") as HTMLTextAreaElement).disabled).toBe(true);
    expect((document.getElementById("submit") as HTMLButtonElement).disabled).toBe(true);
    expect(document.getElementById("solveMessage")!.textContent).toBe("Locked!");

    (document.getElementById("rounds") as HTMLSelectElement).value = "5";
    (document.getElementById("categoryPick") as HTMLSelectElement).value = "Movie";
    (document.getElementById("soundOn") as HTMLInputElement).checked = false;
    expect(ui.getRoomSettings()).toEqual({ rounds: 5, category: "Movie", sound: false });
  });
});
