import { describe, expect, it } from "vitest";
import { BANK } from "./phrases";

function wordInitials(phrase: string): string[] {
  return phrase
    .replace(/[^a-zA-Z0-9\s']/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase());
}

function clueInitials(clue: string): string[] {
  return clue
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => token.replace(/\./g, "")[0].toUpperCase());
}

describe("phrase bank", () => {
  it("has unique ids and non-empty category, initials, and answer fields", () => {
    const ids = BANK.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);

    BANK.forEach((phrase) => {
      expect(phrase.category.trim().length).toBeGreaterThan(0);
      expect(phrase.initials.trim().length).toBeGreaterThan(0);
      expect(phrase.answer.trim().length).toBeGreaterThan(0);
    });
  });

  it("has initials clues that match the words of each answer", () => {
    const mismatches = BANK.filter((phrase) => {
      const expected = wordInitials(phrase.answer);
      const actual = clueInitials(phrase.initials);
      return expected.join("") !== actual.join("");
    }).map((phrase) => `${phrase.id}: "${phrase.initials}" vs "${phrase.answer}"`);

    expect(mismatches).toEqual([]);
  });
});
