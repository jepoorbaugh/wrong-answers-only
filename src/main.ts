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
  type Unsubscribe,
} from "firebase/database";
import type { User } from "firebase/auth";
import { initFirebase } from "./firebase";
import { chooseDeck } from "./phrases";
import type { Answer, GamePhase, GameState, Phrase, Player, RoomSettings, ScreenId, SoundKind } from "./types";
import { cleanName, codeGen, confetti, getEl, norm, shuffle, soundFx } from "./utils";

let db: Database | null = null;
let user: User | null = null;
let room: string | null = null;
let roomRef: DatabaseReference | null = null;
let playersRef: DatabaseReference | null = null;
let stateRef: DatabaseReference | null = null;
let unsubscribers: Unsubscribe[] = [];
let isHost = false;
let myName = "";
let timerHandle: number | undefined;
let toastHandle: number | undefined;
let lastPhase: GamePhase | "" = "";
let lastRound = -1;
let sound = true;
const localCustom: Phrase[] = [];
let roomDataPhrase: Record<string, Phrase> = {};

const screens: readonly ScreenId[] = ["join", "lobby", "game", "final"];

function screen(id: ScreenId): void {
  screens.forEach((s) => getEl(s).classList.toggle("hidden", s !== id));
}

function notify(msg: string): void {
  const toast = getEl("toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  clearTimeout(toastHandle);
  toastHandle = window.setTimeout(() => toast.classList.add("hidden"), 2600);
}

function playSound(kind: SoundKind): void {
  soundFx(kind, sound);
}

function dbReady(): boolean {
  return !!(db && user);
}

function sayConnection(s: string): void {
  getEl("connection").textContent = s;
}

function requireReady(): boolean {
  if (!dbReady()) {
    notify("Finish Firebase setup first, then refresh this page.");
    return false;
  }
  return true;
}

function roomPath(): string {
  return `rooms/${room}`;
}

async function init(): Promise<void> {
  try {
    const client = await initFirebase();
    db = client.db;
    user = client.user;
    sayConnection("Connected. Ready to play!");
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (message.startsWith("Setup needed:")) {
      sayConnection(message);
    } else {
      sayConnection(`Connection problem: ${message}`);
      console.error(e);
    }
  }
}

function clearListeners(): void {
  unsubscribers.forEach((unsub) => unsub());
  unsubscribers = [];
}

function listenRoom(): void {
  if (!db || !user || !room) return;
  clearListeners();

  roomRef = ref(db, roomPath());
  playersRef = child(roomRef, "players");
  stateRef = child(roomRef, "state");

  unsubscribers.push(
    onValue(
      playersRef,
      (snap) => renderPlayers((snap.val() as Record<string, Player> | null) || {}),
      (e) => notify(e.message),
    ),
    onValue(
      stateRef,
      (snap) => {
        const st = snap.val() as GameState | null;
        if (st) {
          void renderState(st);
        }
      },
      (e) => notify(e.message),
    ),
    onValue(child(roomRef, "settings"), (snap) => {
      const v = (snap.val() as Partial<RoomSettings> | null) || {};
      sound = v.sound !== false;
    }),
  );

  void onDisconnect(child(playersRef, user.uid)).remove();
  getEl("roomDisplay").textContent = room;
  getEl<HTMLInputElement>("roomCode").value = room;
  screen("lobby");
}

async function createRoom(): Promise<void> {
  if (!requireReady() || !db || !user) return;
  myName = cleanName(getEl<HTMLInputElement>("name").value);
  room = codeGen();
  isHost = true;

  try {
    const targetRef = ref(db, roomPath());
    await set(targetRef, {
      createdAt: serverTimestamp(),
      hostId: user.uid,
      settings: { rounds: 7, category: "All", sound: true },
      players: {
        [user.uid]: {
          name: myName,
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
    listenRoom();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    notify(`Couldn't create room: ${message}`);
  }
}

async function joinRoom(): Promise<void> {
  if (!requireReady() || !db || !user) return;
  myName = cleanName(getEl<HTMLInputElement>("name").value);
  room = (getEl<HTMLInputElement>("roomCode").value || "").trim().toUpperCase();
  isHost = false;

  if (!/^[A-Z2-9]{5}$/.test(room)) {
    notify("Enter a valid 5-character room code.");
    return;
  }

  try {
    const targetRef = ref(db, roomPath());
    const snap = await get(targetRef);
    if (!snap.exists()) {
      notify("That room doesn't exist. Check the code.");
      return;
    }
    const data = snap.val() as { state?: { phase?: GamePhase } };
    if (data.state?.phase !== "lobby") {
      notify("That game has already started.");
      return;
    }
    await set(child(targetRef, `players/${user.uid}`), {
      name: myName,
      isHost: false,
      joinedAt: serverTimestamp(),
    });
    listenRoom();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    notify(`Couldn't join: ${message}`);
  }
}

function renderPlayers(players: Record<string, Player>): void {
  const arr = Object.entries(players);
  getEl("playerCount").textContent = String(arr.length);
  const list = getEl("playerList");
  list.innerHTML = "";

  arr.forEach(([id, p]) => {
    const li = document.createElement("li");
    const left = document.createElement("span");
    const right = document.createElement("span");
    left.textContent = p.name + (id === user?.uid ? " (you)" : "");
    right.innerHTML = p.isHost ? '<span class="hosttag">HOST ★</span>' : "";
    li.append(left, right);
    list.append(li);
  });

  getEl("hostSettings").classList.toggle("hidden", !isHost);
  getEl("lobbyMessage").textContent =
    arr.length < 2 ? "Invite at least one more player." : "Everyone's in. Host can start when ready.";
  getEl<HTMLButtonElement>("start").disabled = arr.length < 2;
}

async function addCustom(): Promise<void> {
  if (!isHost) return;
  const answer = prompt("Enter the full famous phrase or answer:");
  if (!answer?.trim()) return;
  const initials = prompt("Enter the initials clue (example: I. L. Y.):");
  if (!initials?.trim()) return;
  const category = prompt("Category? Movie, Song, Quote, Bible, Sports or General", "General") || "General";

  const item: Phrase = {
    id: `c${Date.now()}`,
    category,
    answer: answer.trim().slice(0, 120),
    initials: initials.trim().slice(0, 100),
  };
  localCustom.push(item);
  notify("Custom phrase added for this host's game.");
}

async function startGame(): Promise<void> {
  if (!isHost || !roomRef || !playersRef || !stateRef) return;

  const settings: RoomSettings = {
    rounds: Number(getEl<HTMLSelectElement>("rounds").value) || 7,
    category: getEl<HTMLSelectElement>("categoryPick").value,
    sound: getEl<HTMLInputElement>("soundOn").checked,
  };
  const deck = chooseDeck(settings, localCustom);
  if (deck.length < settings.rounds) {
    notify("Not enough phrases in that category for this many rounds.");
    return;
  }

  const order = shuffle(deck)
    .slice(0, settings.rounds)
    .map((p) => p.id);
  const phraseMap: Record<string, Phrase> = {};
  deck.forEach((p) => {
    phraseMap[p.id] = p;
  });
  const customObj: Record<string, Phrase> = {};
  localCustom.forEach((p) => {
    customObj[p.id] = p;
  });

  await update(roomRef, { settings, phraseMap: { ...phraseMap }, customPhrases: customObj });
  const players = ((await get(playersRef)).val() as Record<string, Player> | null) || {};
  const scores: Record<string, number> = {};
  Object.keys(players).forEach((id) => {
    scores[id] = 0;
  });

  await set(stateRef, {
    phase: "solve",
    round: 1,
    rounds: settings.rounds,
    order,
    used: [],
    scores,
    answers: {},
    votes: {},
    deadline: Date.now() + 30000,
    doubleRound: Math.ceil(Math.random() * settings.rounds),
  });
  sound = settings.sound;
  notify("Game on!");
}

function getPhrase(st: GameState): Phrase | null {
  const id = st.order?.[st.round - 1];
  return id ? roomDataPhrase[id] || null : null;
}

async function renderState(st: GameState): Promise<void> {
  if (!roomRef || !user) return;
  if (st.phase === "lobby") {
    screen("lobby");
    return;
  }
  if (st.phase === "final") {
    screen("final");
    await renderFinal(st);
    return;
  }

  screen("game");
  getEl("roundNo").textContent = String(st.round);
  getEl("roundTotal").textContent = String(st.rounds || 7);

  const snap = await get(child(roomRef, "phraseMap"));
  roomDataPhrase = (snap.val() as Record<string, Phrase> | null) || {};
  const phrase = getPhrase(st);
  if (!phrase) {
    notify("Phrase data missing. Please start a new room.");
    return;
  }

  getEl("category").textContent = phrase.category.toUpperCase();
  getEl("clue").textContent = phrase.initials;
  getEl("roundBadge").textContent = st.round === st.doubleRound ? "⚡ DOUBLE POINTS ROUND" : `ROUND ${st.round}`;

  (["solveArea", "voteArea", "resultsArea"] as const).forEach((id) => getEl(id).classList.add("hidden"));

  if (st.phase === "solve") {
    getEl("solveArea").classList.remove("hidden");
    const mine = st.answers?.[user.uid];
    getEl<HTMLTextAreaElement>("answer").disabled = !!mine;
    getEl<HTMLButtonElement>("submit").disabled = !!mine;
    getEl("solveMessage").textContent = mine ? "Answer locked in. Waiting for everyone…" : "";
    if (st.round !== lastRound || lastPhase !== st.phase) {
      getEl<HTMLTextAreaElement>("answer").value = "";
      lastRound = st.round;
    }
    startCountdown(st.deadline, "solve");
    if (isHost) void checkPhaseComplete(st);
  } else if (st.phase === "vote") {
    getEl("voteArea").classList.remove("hidden");
    renderVotes(st);
    startCountdown(st.voteDeadline, "vote");
    if (isHost) void checkPhaseComplete(st);
  } else if (st.phase === "results") {
    getEl("resultsArea").classList.remove("hidden");
    renderRoundResults(st, phrase);
    getEl("next").classList.toggle("hidden", !isHost);
    getEl("waitingNext").textContent = isHost ? "Ready? Start the next round." : "Waiting for the host…";
  }

  lastPhase = st.phase;
}

async function checkPhaseComplete(st: GameState): Promise<void> {
  if (!playersRef || !stateRef) return;
  try {
    const players = ((await get(playersRef)).val() as Record<string, Player> | null) || {};
    const latest = (await get(stateRef)).val() as GameState | null;
    if (!latest || latest.phase !== st.phase) return;

    const ids = Object.keys(players);
    const answers = latest.answers || {};
    const votes = latest.votes || {};

    if (st.phase === "solve" && ids.length && ids.every((id) => answers[id])) {
      const wrong = Object.values(answers).filter((a) => !a.isCorrect).length;
      if (wrong >= 2) {
        await runTransaction(stateRef, (cur: GameState | null) =>
          cur && cur.phase === "solve" ? { ...cur, phase: "vote", voteDeadline: Date.now() + 15000, votes: {} } : cur,
        );
      } else {
        await finishRound();
      }
    } else if (st.phase === "vote" && ids.length && ids.every((id) => votes[id])) {
      await finishRound();
    }
  } catch (e) {
    console.error("Phase check failed", e);
  }
}

function startCountdown(deadline: number | undefined, phase: "solve" | "vote"): void {
  clearInterval(timerHandle);
  const tick = () => {
    const left = Math.max(0, Math.ceil(((deadline || Date.now()) - Date.now()) / 1000));
    if (phase === "solve") {
      const timerEl = getEl("timer");
      timerEl.textContent = String(left);
      timerEl.classList.toggle("urgent", left <= 8);
      getEl("timeBar").style.width = `${(left / 30) * 100}%`;
    } else {
      getEl("voteClock").textContent = `Voting closes in ${left}s`;
    }
    if (left <= 0) {
      clearInterval(timerHandle);
      if (isHost) void advanceExpired(phase);
    }
  };
  tick();
  timerHandle = window.setInterval(tick, 250);
}

async function submitAnswer(auto = false): Promise<void> {
  if (!stateRef || !user) return;
  const st = (await get(stateRef)).val() as GameState | null;
  if (!st || st.phase !== "solve" || st.answers?.[user.uid]) return;

  const text = getEl<HTMLTextAreaElement>("answer").value.trim().slice(0, 120);
  if (!text && !auto) {
    notify("Write an answer first!");
    return;
  }

  const phrase = getPhrase(st);
  if (!phrase) return;
  const correct = !!text && norm(text) === norm(phrase.answer);
  const answer: Answer = {
    text: text || "(time ran out)",
    isCorrect: correct,
    name: myName,
    submittedAt: Date.now(),
  };

  const result = await runTransaction(child(stateRef, `answers/${user.uid}`), (current) => current || answer);
  if (result.committed) {
    getEl<HTMLTextAreaElement>("answer").disabled = true;
    getEl<HTMLButtonElement>("submit").disabled = true;
    getEl("solveMessage").textContent = "Locked in! Waiting…";
    playSound("submit");
    if (correct) notify("Nailed it!");
  }
}

async function advanceExpired(phase: "solve" | "vote"): Promise<void> {
  if (!stateRef || !playersRef) return;
  const latest = (await get(stateRef)).val() as GameState | null;
  if (!latest || latest.phase !== phase) return;

  if (phase === "solve") {
    const players = ((await get(playersRef)).val() as Record<string, Player> | null) || {};
    const answers = latest.answers || {};
    const missing = Object.keys(players).filter((id) => !answers[id]);

    for (const id of missing) {
      await runTransaction(
        child(stateRef, `answers/${id}`),
        (v) =>
          v || {
            text: "(no answer)",
            isCorrect: false,
            name: players[id].name || "Player",
            submittedAt: Date.now(),
          },
      );
    }

    const updatedAnswers = ((await get(child(stateRef, "answers"))).val() as Record<string, Answer> | null) || {};
    const wrong = Object.values(updatedAnswers).filter((a) => !a.isCorrect);
    if (wrong.length >= 2) {
      await runTransaction(stateRef, (s: GameState | null) =>
        s && s.phase === "solve" ? { ...s, phase: "vote", voteDeadline: Date.now() + 15000, votes: {} } : s,
      );
    } else {
      await finishRound();
    }
  } else if (phase === "vote") {
    await finishRound();
  }
}

function renderVotes(st: GameState): void {
  if (!user) return;
  const all = st.answers || {};
  const wrong = Object.entries(all).filter(([, a]) => !a.isCorrect);
  const mine = st.votes?.[user.uid];
  const voteList = getEl("voteList");
  voteList.innerHTML = "";

  shuffle(wrong).forEach(([pid, a]) => {
    const row = document.createElement("div");
    const txt = document.createElement("strong");
    row.className = "answer";
    txt.textContent = a.text;
    row.append(txt);

    if (!mine && pid !== user?.uid) {
      const btn = document.createElement("button");
      btn.textContent = "Vote";
      btn.onclick = () => void castVote(pid);
      btn.style.width = "auto";
      row.append(btn);
    } else if (mine === pid) {
      const b = document.createElement("span");
      b.className = "pill";
      b.textContent = "YOUR VOTE";
      row.append(b);
    } else if (pid === user?.uid) {
      const b = document.createElement("span");
      b.className = "tiny";
      b.textContent = "Your answer";
      row.append(b);
    }
    voteList.append(row);
  });

  getEl("voteMessage").textContent = mine
    ? "Vote recorded. The reveal is coming…"
    : "Pick your favorite. Your own answer is off-limits.";
  getEl<HTMLButtonElement>("skipVote").disabled = !!mine;
}

async function castVote(pid: string): Promise<void> {
  if (!stateRef || !user) return;
  const st = (await get(stateRef)).val() as GameState | null;
  if (st?.phase !== "vote" || st.votes?.[user.uid] || pid === user.uid || st.answers?.[pid]?.isCorrect) return;

  const r = await runTransaction(child(stateRef, `votes/${user.uid}`), (v) => v || pid);
  if (r.committed) {
    playSound("vote");
    notify("Vote locked!");
  }
}

async function skipVote(): Promise<void> {
  if (!stateRef || !user) return;
  const st = (await get(stateRef)).val() as GameState | null;
  if (st?.phase !== "vote" || st.votes?.[user.uid]) return;
  await runTransaction(child(stateRef, `votes/${user.uid}`), (v) => v || "skip");
}

async function finishRound(): Promise<void> {
  if (!stateRef || !playersRef) return;
  const st = (await get(stateRef)).val() as GameState | null;
  if (!st || !["solve", "vote"].includes(st.phase)) return;

  const players = ((await get(playersRef)).val() as Record<string, Player> | null) || {};
  const answers = st.answers || {};
  const votes = st.votes || {};
  const scores: Record<string, number> = { ...(st.scores || {}) };
  Object.keys(players).forEach((id) => {
    scores[id] = scores[id] || 0;
  });

  const correct = Object.entries(answers)
    .filter(([, a]) => a.isCorrect)
    .sort((a, b) => a[1].submittedAt - b[1].submittedAt);
  const multiplier = st.round === st.doubleRound ? 2 : 1;
  correct.forEach(([id], i) => {
    scores[id] += (100 + (i === 0 ? 50 : i === 1 ? 25 : 0)) * multiplier;
  });

  const counts: Record<string, number> = {};
  Object.values(votes).forEach((v) => {
    if (v !== "skip") counts[v] = (counts[v] || 0) + 1;
  });
  const ranked: [string, number][] = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  ranked.forEach(([id], i) => {
    if (i < 3) scores[id] += [50, 25, 10][i] * multiplier;
  });

  const result = await runTransaction(stateRef, (current: GameState | null) => {
    if (!current || !["solve", "vote"].includes(current.phase)) return;
    const history = [
      ...(current.roundHistory || []),
      {
        round: current.round,
        answers,
        votes,
        ranked,
        correct: correct.map((x) => x[0]),
      },
    ];
    return {
      ...current,
      phase: "results",
      scores,
      roundHistory: history,
      lastRanked: ranked,
      lastAnswers: answers,
      lastCorrect: correct.map((x) => x[0]),
      lastMultiplier: multiplier,
    };
  });

  if (result.committed) {
    playSound("win");
  }
}

function renderRoundResults(st: GameState, phrase: Phrase): void {
  const root = getEl("roundResults");
  root.innerHTML = "";

  const p = document.createElement("p");
  p.className = "center hint";
  p.textContent = `The phrase was: ${phrase.answer}`;
  root.append(p);

  const correct = st.lastCorrect || [];
  correct.forEach((id, i) => {
    const a = st.lastAnswers?.[id];
    const line = document.createElement("div");
    line.className = "scoreline";
    const pts = (100 + (i === 0 ? 50 : i === 1 ? 25 : 0)) * (st.lastMultiplier || 1);
    line.textContent = `${a?.name || "Player"} got it! +${pts}`;
    root.append(line);
  });

  (st.lastRanked || []).slice(0, 3).forEach(([id, votes], i) => {
    const a = st.lastAnswers?.[id];
    const line = document.createElement("div");
    line.className = "scoreline";
    line.textContent = `${["🥇", "🥈", "🥉"][i]} ${a?.name || "Player"} — "${a?.text || ""}" (${votes} votes)`;
    const pts = [50, 25, 10][i] * (st.lastMultiplier || 1);
    const strong = document.createElement("strong");
    strong.textContent = `+${pts}`;
    line.append(strong);
    root.append(line);
  });

  if (!correct.length && !st.lastRanked?.length) {
    const x = document.createElement("p");
    x.className = "center hint";
    x.textContent = "A round of glorious chaos. No points this time.";
    root.append(x);
  }
}

async function nextRound(): Promise<void> {
  if (!isHost || !stateRef) return;
  const st = (await get(stateRef)).val() as GameState | null;
  if (!st || st.phase !== "results") return;

  if (st.round >= (st.rounds || 7)) {
    await update(stateRef, { phase: "final" });
    return;
  }

  await update(stateRef, {
    phase: "solve",
    round: st.round + 1,
    answers: {},
    votes: {},
    deadline: Date.now() + 30000,
    lastRanked: null,
    lastAnswers: null,
    lastCorrect: null,
  });
}

async function renderFinal(st: GameState): Promise<void> {
  if (!playersRef) return;
  const players = ((await get(playersRef)).val() as Record<string, Player> | null) || {};
  const entries = Object.entries(st.scores || {})
    .map(([id, score]) => ({ id, name: players[id]?.name || "Player", score }))
    .sort((a, b) => b.score - a.score);

  getEl("champion").textContent = entries.length ? `🏆 ${entries[0].name} wins!` : "🏆 Game over!";
  const finalScores = getEl("finalScores");
  finalScores.innerHTML = "";

  entries.forEach((p, i) => {
    const row = document.createElement("div");
    row.className = "scoreline";
    const name = document.createElement("span");
    const score = document.createElement("strong");
    name.textContent = `${["🥇", "🥈", "🥉"][i] || `${i + 1}.`} ${p.name}`;
    score.textContent = `${p.score} pts`;
    row.append(name, score);
    finalScores.append(row);
  });

  const awards = getEl("awards");
  awards.innerHTML = "<h3 class='center'>Bonus bragging rights</h3>";
  const stats: Record<string, { name: string; votes: number; correct: number; wrong: number }> = {};
  entries.forEach((p) => {
    stats[p.id] = { name: p.name, votes: 0, correct: 0, wrong: 0 };
  });

  (st.roundHistory || []).forEach((round) => {
    Object.entries(round.votes || {}).forEach(([, target]) => {
      if (target !== "skip" && stats[target]) stats[target].votes++;
    });
    Object.entries(round.answers || {}).forEach(([id, a]) => {
      if (stats[id]) {
        if (a.isCorrect) stats[id].correct++;
        else stats[id].wrong++;
      }
    });
  });

  const awardDefs: [string, (x: { votes: number; correct: number; wrong: number }) => number][] = [
    ["Crowd Favorite", (x) => x.votes],
    ["Fastest Thinker", (x) => x.correct],
    ["Most Creative Wrong Answers", (x) => x.wrong],
  ];

  awardDefs.forEach(([label, metric]) => {
    const winner = Object.values(stats).sort((a, b) => metric(b) - metric(a))[0];
    if (winner && metric(winner) > 0) {
      const line = document.createElement("p");
      line.className = "hint center";
      line.textContent = `${label}: ${winner.name} (${metric(winner)})`;
      awards.append(line);
    }
  });

  confetti();
  playSound("win");
}

async function rematch(): Promise<void> {
  if (!isHost || !roomRef || !playersRef || !stateRef) {
    notify("Ask the host to start the rematch.");
    return;
  }

  const players = ((await get(playersRef)).val() as Record<string, Player> | null) || {};
  const scores: Record<string, number> = {};
  Object.keys(players).forEach((id) => {
    scores[id] = 0;
  });

  const settings = ((await get(child(roomRef, "settings"))).val() as RoomSettings | null) || {
    rounds: 7,
    category: "All",
    sound: true,
  };
  const deck = chooseDeck(settings, localCustom);
  if (deck.length < settings.rounds) {
    notify("Not enough phrases.");
    return;
  }

  const order = shuffle(deck)
    .slice(0, settings.rounds)
    .map((p) => p.id);
  const map: Record<string, Phrase> = {};
  deck.forEach((p) => {
    map[p.id] = p;
  });

  await update(roomRef, { phraseMap: map });
  await set(stateRef, {
    phase: "solve",
    round: 1,
    rounds: settings.rounds,
    order,
    scores,
    answers: {},
    votes: {},
    deadline: Date.now() + 30000,
    doubleRound: Math.ceil(Math.random() * settings.rounds),
  });
}

async function leave(): Promise<void> {
  if (roomRef && playersRef && user) {
    try {
      await set(child(playersRef, user.uid), null);
    } catch {
      // Ignore cleanup errors on leave
    }
  }
  clearListeners();
  clearInterval(timerHandle);
  room = null;
  roomRef = null;
  playersRef = null;
  stateRef = null;
  isHost = false;
  roomDataPhrase = {};
  screen("join");
}

getEl("createBtn").onclick = () => void createRoom();
getEl("joinBtn").onclick = () => void joinRoom();
getEl("start").onclick = () => void startGame();
getEl("submit").onclick = () => void submitAnswer(false);
getEl("skipVote").onclick = () => void skipVote();
getEl("next").onclick = () => void nextRound();
getEl("leave").onclick = () => void leave();
getEl("copyCode").onclick = () => {
  if (!room) return;
  const code = room;
  navigator.clipboard
    ?.writeText(code)
    .then(() => notify("Room code copied!"))
    .catch(() => notify(`Room code: ${code}`));
};
getEl("addCustom").onclick = () => void addCustom();
getEl("rematch").onclick = () => void rematch();
getEl("newRoom").onclick = () => void leave();

void init();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((e) => console.log("Service worker:", e));
  });
}
