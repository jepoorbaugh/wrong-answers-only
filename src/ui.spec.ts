// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UI } from "./ui";
import type { GameState, Phrase } from "./types";

function mountDom(): void {
  document.body.innerHTML = `
    <section id="join">
      <input id="name" />
      <input id="roomCode" />
      <button id="joinBtn"></button>
      <button id="createBtn"></button>
      <button id="showRules"></button>
      <p id="connection"></p>
    </section>
    <section id="rules" class="hidden">
      <button id="backFromRules"></button>
    </section>
    <section id="lobby" class="hidden">
      <div id="roomDisplay"></div>
      <button id="copyCode"></button>
      <span id="playerCount"></span>
      <ul id="playerList"></ul>
      <div id="hostSettings" class="hidden">
        <select id="rounds"><option value="5">5</option><option value="7" selected>7</option></select>
        <select id="categoryPick"><option value="All">All</option></select>
        <input id="soundOn" type="checkbox" checked />
        <button id="addCustom"></button>
        <button id="start"></button>
      </div>
      <p id="lobbyMessage"></p>
      <button id="leave"></button>
    </section>
    <section id="game" class="hidden">
      <span id="roundNo"></span>
      <span id="roundTotal"></span>
      <div id="category"></div>
      <div id="difficulty"></div>
      <span id="roundBadge"></span>
      <div id="creativePrompt" class="hidden"><div id="scenario"></div></div>
      <div id="clue"></div>
      <div id="solveArea">
        <div id="timer">40</div>
        <div class="progress"><div id="timeBar"></div></div>
        <textarea id="answer"></textarea>
        <button id="submit"></button>
        <p id="solveMessage"></p>
      </div>
      <div id="voteArea" class="hidden">
        <div id="voteList"></div>
        <p id="voteMessage"></p>
        <div id="voteClock"></div>
      </div>
      <div id="resultsArea" class="hidden">
        <div id="roundResults"></div>
        <button id="next" class="hidden"></button>
        <p id="waitingNext"></p>
      </div>
    </section>
    <section id="final" class="hidden">
      <div id="finale" class="hidden">
        <div id="finaleStage"></div>
        <div id="finaleCard">
          <div id="finaleIcon"></div>
          <div id="finaleTitle"></div>
          <div id="finaleName"></div>
          <div id="finalePoints"></div>
          <p id="finaleDetail"></p>
        </div>
        <div class="progress"><div id="finaleBar"></div></div>
        <p id="finaleProgress"></p>
        <button id="advanceFinale" class="hidden"></button>
        <button id="viewLeaderboard"></button>
      </div>
      <div id="leaderboard" class="hidden">
        <div id="champion"></div>
        <div id="finalScores"></div>
        <div id="awards"></div>
        <button id="rematch"></button>
        <button id="newRoom"></button>
      </div>
    </section>
    <div id="toast" class="hidden"></div>
  `;
}

describe("UI (V6)", () => {
  let ui: UI;

  beforeEach(() => {
    vi.useRealTimers();
    mountDom();
    ui = new UI({ doc: document, playSoundFn: vi.fn(), celebrateFn: vi.fn() });
  });

  it("shows only the requested screen including rules", () => {
    ui.showScreen("rules");
    expect(document.getElementById("rules")!.classList.contains("hidden")).toBe(false);
    expect(document.getElementById("join")!.classList.contains("hidden")).toBe(true);
    expect(document.getElementById("game")!.classList.contains("hidden")).toBe(true);
  });

  it("renders regular and creative round headers with difficulty labels", () => {
    const regular: Phrase = {
      id: "p1",
      category: "Movie",
      initials: "I. B. B.",
      answer: "I'll be back",
      difficulty: "Easy",
      type: "regular",
    };
    ui.renderRoundHeader(1, 7, regular);
    expect(document.getElementById("game")!.classList.contains("creative")).toBe(false);
    expect(document.getElementById("category")!.textContent).toBe("Movies & TV");
    expect(document.getElementById("difficulty")!.textContent).toBe("Easy • 40 seconds");
    expect(document.getElementById("difficulty")!.dataset.level).toBe("Easy");
    expect(document.getElementById("roundBadge")!.textContent).toBe("REGULAR ROUND");
    expect(document.getElementById("creativePrompt")!.classList.contains("hidden")).toBe(true);

    const creative: Phrase = {
      id: "creative0",
      category: "Creative",
      scenario: "Worst first date line",
      initials: "I H B",
      type: "creative",
    };
    ui.renderRoundHeader(2, 7, creative);
    expect(document.getElementById("game")!.classList.contains("creative")).toBe(true);
    expect(document.getElementById("category")!.textContent).toBe("WRONG ANSWERS ONLY");
    expect(document.getElementById("roundBadge")!.textContent).toBe("NO RIGHT ANSWER");
    expect(document.getElementById("creativePrompt")!.classList.contains("hidden")).toBe(false);
    expect(document.getElementById("scenario")!.textContent).toBe("Worst first date line");
    expect(document.getElementById("clue")!.textContent).toBe("I H B");
  });

  it("renders vote list in stable order without self-vote buttons", () => {
    const onVote = vi.fn();
    const phrase: Phrase = { id: "c0", category: "Creative", initials: "A B C", type: "creative" };
    const state: GameState = {
      phase: "vote",
      round: 1,
      answers: {
        u1: { text: "Mine", isCorrect: false, name: "Alice", submittedAt: 1 },
        u2: { text: "Bob's", isCorrect: false, name: "Bob", submittedAt: 2 },
        u3: { text: "Cara's", isCorrect: false, name: "Cara", submittedAt: 3 },
      },
      votes: {},
    };
    ui.renderVoteList(["u3", "u1", "u2"], state, phrase, "u1", false, () => true, onVote);

    const rows = document.querySelectorAll("#voteList .answer");
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain("Cara's");
    expect(rows[1].textContent).toContain("Your answer");
    (rows[0].querySelector("button") as HTMLButtonElement).click();
    expect(onVote).toHaveBeenCalledWith("u3");
  });

  it("renders round results with prominent answer reveal and standings", () => {
    const phrase: Phrase = { id: "p1", category: "Movie", initials: "I. B. B.", answer: "I'll be back", type: "regular" };
    ui.renderRoundResults(
      {
        phase: "results",
        round: 1,
        roster: { u1: { name: "Alice", isHost: true }, u2: { name: "Bob", isHost: false } },
        lastCorrect: ["u1"],
        lastRanked: [{ id: "u2", count: 1, place: 1, points: 100 }],
        lastAnswers: { u2: { text: "Ice bucket", isCorrect: false, name: "Bob", submittedAt: 1 } },
      },
      phrase,
      [
        { id: "u1", name: "Alice", score: 100, rank: 1, bonus: 0 },
        { id: "u2", name: "Bob", score: 100, rank: 1, bonus: 0 },
      ],
    );

    const text = document.getElementById("roundResults")!.textContent!;
    expect(text).toContain("THE CORRECT ANSWER");
    expect(text).toContain("I'll be back");
    expect(text).toContain("Alice");
    expect(text).toContain("Ice bucket");
    expect(text).toContain("Current standings");
  });

  it("renders finale reveal step and co-champion leaderboard", () => {
    ui.renderFinaleStep(
      {
        stage: "Bonus awards",
        title: "Crowd favorite",
        icon: "🎭",
        name: "Bob",
        points: "+100 points",
        detail: "3 votes",
        ms: 3200,
      },
      0,
      4,
      0.5,
      true,
      true,
    );
    expect(document.getElementById("finale")!.classList.contains("hidden")).toBe(false);
    expect(document.getElementById("finaleName")!.textContent).toBe("Bob");
    expect(document.getElementById("advanceFinale")!.classList.contains("hidden")).toBe(false);

    ui.showLeaderboard(
      {
        phase: "final",
        round: 5,
        roster: { u1: { name: "Alice", isHost: true }, u2: { name: "Bob", isHost: false } },
        baseScores: { u1: 100, u2: 100 },
        finalBonus: { votes: ["u1", "u2"], correct: [] },
      },
      [
        { id: "u1", name: "Alice", score: 200, rank: 1, bonus: 100 },
        { id: "u2", name: "Bob", score: 200, rank: 1, bonus: 100 },
      ],
      false,
    );
    expect(document.getElementById("champion")!.textContent).toContain("Alice & Bob share the win!");
    expect(document.getElementById("rematch")!.classList.contains("hidden")).toBe(true);
    expect(document.getElementById("awards")!.textContent).toContain("Crowd favorite");
  });

  it("updates 40-second countdown bar and toggles urgent class at <= 8s", () => {
    vi.useFakeTimers();
    let remaining = 20;
    const onExpire = vi.fn();

    ui.startCountdown("solve", () => remaining, onExpire);
    expect(document.getElementById("timer")!.textContent).toBe("20");
    expect(document.getElementById("timeBar")!.style.width).toBe("50%");
    expect(document.getElementById("timer")!.classList.contains("urgent")).toBe(false);

    remaining = 5;
    vi.advanceTimersByTime(200);
    expect(document.getElementById("timer")!.classList.contains("urgent")).toBe(true);

    remaining = 0;
    vi.advanceTimersByTime(200);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });
});
