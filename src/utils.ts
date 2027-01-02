import type { SoundKind } from "./types";

export function getEl<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing element #${id}`);
  }
  return el as T;
}

export function cleanName(v: string): string {
  return (v || "").replace(/[.#$\/\[\]\u0000-\u001f]/g, "").trim().slice(0, 14) || "Player";
}

export function words(phrase: string): string[] {
  return String(phrase || "").match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || [];
}

export function makeInitials(phrase: string): string {
  return words(phrase)
    .map((w) => Array.from(w)[0].toUpperCase() + ".")
    .join(" ");
}

export function getDifficulty(phrase: string): "Easy" | "Medium" | "Hard" {
  const n = words(phrase).length;
  const len = phrase.length;
  return n <= 5 && len <= 25 ? "Easy" : n <= 9 && len <= 48 ? "Medium" : "Hard";
}

export function ordinal(n: number): string {
  return n + ([11, 12, 13].includes(n % 100) ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th"));
}

export function uniqueId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function norm(s: string): string {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

export function shuffle<T>(a: readonly T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

export function codeGen(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

export function soundFx(kind: SoundKind, enabled: boolean): void {
  if (!enabled) return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const c = new AudioCtx();
    const o = c.createOscillator();
    const g = c.createGain();
    o.connect(g);
    g.connect(c.destination);
    o.type = "sine";
    o.frequency.value = kind === "win" ? 880 : kind === "tick" ? 500 : kind === "vote" ? 660 : 350;
    g.gain.setValueAtTime(0.07, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.18);
    o.start();
    o.stop(c.currentTime + 0.19);
    o.onended = () => {
      void c.close();
    };
  } catch {
    // Ignore audio context errors when autoplay/audio is unavailable
  }
}

export function confetti(): void {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const colors = ["#9274ff", "#ff6ba6", "#ffd166", "#66e6b4"];
  for (let i = 0; i < 65; i++) {
    const e = document.createElement("i");
    e.className = "confetti";
    e.style.left = `${Math.random() * 100}vw`;
    e.style.background = colors[i % 4];
    e.style.animationDelay = `${Math.random() * 0.8}s`;
    document.body.appendChild(e);
    setTimeout(() => e.remove(), 3800);
  }
}
