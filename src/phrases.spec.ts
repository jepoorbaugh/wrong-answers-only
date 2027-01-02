import { describe, expect, it } from "vitest";
import { BANK, buildCreativePhrases, CATEGORY_LABELS, CREATIVE_BANK } from "./phrases";
import { makeInitials, words } from "./utils";

describe("phrase bank", () => {
  it("has unique ids, non-empty fields, valid categories, and auto-generated initials/difficulty", () => {
    const ids = BANK.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);

    BANK.forEach((phrase) => {
      expect(CATEGORY_LABELS[phrase.category]).toBeTruthy();
      expect(phrase.initials.trim().length).toBeGreaterThan(0);
      expect(phrase.answer?.trim().length).toBeGreaterThan(0);
      expect(phrase.initials).toBe(makeInitials(phrase.answer || ""));
      expect(["Easy", "Medium", "Hard"]).toContain(phrase.difficulty);
      expect(phrase.type).toBe("regular");
    });
  });

  it("has distinct creative scenarios with 3-6 letter initials", () => {
    const scenarios = CREATIVE_BANK.map(([scenario]) => scenario);
    expect(new Set(scenarios).size).toBe(104);

    const creativePhrases = buildCreativePhrases();
    creativePhrases.forEach((phrase) => {
      expect(phrase.type).toBe("creative");
      expect(phrase.category).toBe("Creative");
      expect(phrase.scenario?.trim().length).toBeGreaterThan(0);
      const count = words(phrase.initials).length;
      expect(count).toBeGreaterThanOrEqual(3);
      expect(count).toBeLessThanOrEqual(6);
    });
  });
});
