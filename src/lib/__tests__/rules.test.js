import { describe, it, expect } from "vitest";
import { findBrokenRules } from "../rules.js";
import { generatePick, weightedSample } from "../generator.js";
import { combinations } from "../stats.js";
import {
  BIRTHDAY_RANGE_TOP,
  MAX_BIRTHDAY_NUMBERS,
  checkBirthdayLimit,
  checkDigitDiversity,
  checkMixedParity,
  checkNoArithmeticPattern,
  checkNoConsecutiveRun,
  checkNotAllLow,
  checkSpread,
  checkSumWindow,
} from "./ruleOracles.js";

// Spec §5 verification loop: 10k simulated tickets, 5σ bands.
const ITERATIONS = 10000;
const sigmaBound = (p, n, k = 5) => k * Math.sqrt((p * (1 - p)) / n);

// 6/58: sums 119–284 pass, span must be 23+, "low" is 1–29.
const brokenOn658 = (picks) => findBrokenRules(picks, 6, 58);
const SUM_FIGURES_658 = { lowest: 119, highest: 284 };

describe("findBrokenRules — known answers on 6/58 (spec §5)", () => {
  it("a ticket that meets every rule breaks nothing", () => {
    expect(brokenOn658([5, 18, 33, 41, 47, 52])).toEqual([]);
  });

  it("the classic birthday ticket breaks the birthday limit and the sum window", () => {
    expect(brokenOn658([3, 7, 12, 19, 25, 31])).toEqual([
      { rule: "birthday", count: 6, limit: 3 },
      { rule: "sum", sum: 97, ...SUM_FIGURES_658 },
    ]);
  });

  it("birthday limit: 3 numbers from 1–31 pass, 4 break it", () => {
    expect(brokenOn658([5, 18, 27, 41, 47, 52])).toEqual([]);
    expect(brokenOn658([5, 18, 22, 27, 47, 52])).toEqual([
      { rule: "birthday", count: 4, limit: 3 },
    ]);
  });

  it("consecutive: 2 in a row pass; the longest run of 3+ is named", () => {
    expect(brokenOn658([11, 12, 15, 40, 47, 52])).toEqual([]);
    expect(brokenOn658([11, 12, 13, 40, 47, 52])).toEqual([
      { rule: "consecutive", start: 11, length: 3 },
    ]);
    expect(brokenOn658([33, 34, 35, 36, 50, 57])).toEqual([
      { rule: "consecutive", start: 33, length: 4 },
    ]);
  });

  it("evenly spaced: 4 of 6 pass, 5 or 6 of 6 break it", () => {
    expect(brokenOn658([9, 18, 27, 36, 47, 52])).toEqual([]);
    expect(brokenOn658([9, 18, 27, 36, 45, 50])).toEqual([{ rule: "pattern", length: 5 }]);
    expect(brokenOn658([9, 18, 27, 36, 45, 54])).toEqual([{ rule: "pattern", length: 6 }]);
  });

  it("sum window: 118 and 285 break it, 119 and 284 pass", () => {
    expect(brokenOn658([1, 4, 8, 32, 35, 38])).toEqual([
      { rule: "sum", sum: 118, ...SUM_FIGURES_658 },
    ]);
    expect(brokenOn658([1, 4, 9, 32, 35, 38])).toEqual([]);
    expect(brokenOn658([25, 47, 50, 52, 54, 56])).toEqual([]);
    expect(brokenOn658([25, 47, 50, 52, 54, 57])).toEqual([
      { rule: "sum", sum: 285, ...SUM_FIGURES_658 },
    ]);
  });

  it("parity: all even and all odd break it", () => {
    expect(brokenOn658([2, 14, 28, 36, 44, 58])).toEqual([{ rule: "parity", parity: "even" }]);
    expect(brokenOn658([3, 15, 27, 37, 45, 57])).toEqual([{ rule: "parity", parity: "odd" }]);
  });

  it("low/high: all 29 or lower breaks it, all 30 or higher passes", () => {
    expect(brokenOn658([2, 9, 15, 20, 26, 29])).toEqual([
      { rule: "birthday", count: 6, limit: 3 },
      { rule: "sum", sum: 101, ...SUM_FIGURES_658 },
      { rule: "allLow", lowTop: 29 },
    ]);
    expect(brokenOn658([32, 37, 41, 46, 50, 55])).toEqual([]);
  });

  it("spread: a span of 22 breaks it, 23 passes", () => {
    expect(brokenOn658([33, 36, 41, 44, 49, 55])).toEqual([
      { rule: "spread", spread: 22, minimum: 23 },
    ]);
    expect(brokenOn658([33, 36, 41, 44, 49, 56])).toEqual([]);
  });

  it("ending digits: 3 numbers ending in 7 pass, 4 break it", () => {
    expect(brokenOn658([7, 17, 37, 44, 48, 50])).toEqual([]);
    expect(brokenOn658([7, 17, 37, 44, 47, 50])).toEqual([{ rule: "digit", digit: 7, count: 4 }]);
  });

  it("judges the combination, whatever order its numbers are typed in", () => {
    expect(brokenOn658([31, 3, 25, 7, 19, 12])).toEqual(brokenOn658([3, 7, 12, 19, 25, 31]));
  });
});

describe("findBrokenRules — the birthday limit only where a game can meet it", () => {
  it("never flags it on Custom 6/30, where every number is in 1–31", () => {
    expect(findBrokenRules([3, 8, 14, 19, 25, 30], 6, 30)).toEqual([]);
  });
});

const RULE_KEYS = ["birthday", "consecutive", "pattern", "sum", "parity", "allLow", "spread", "digit"];

const oracleVerdicts = (sorted, pick, max, birthdayLimitApplies) => ({
  birthday: birthdayLimitApplies && !checkBirthdayLimit(sorted),
  consecutive: !checkNoConsecutiveRun(sorted),
  pattern: !checkNoArithmeticPattern(sorted),
  sum: !checkSumWindow(sorted, pick, max),
  parity: !checkMixedParity(sorted),
  allLow: !checkNotAllLow(sorted, max),
  spread: !checkSpread(sorted, max),
  digit: !checkDigitDiversity(sorted),
});

const randomTickets = (pick, max) => {
  const numbers = Array.from({ length: max }, (_, i) => i + 1);
  const equalWeights = numbers.map(() => 1);
  return Array.from({ length: ITERATIONS }, () =>
    weightedSample(numbers, equalWeights, pick).sort((a, b) => a - b)
  );
};

// Every ticket's verdict on every rule must equal the independent oracle's.
// Returns how many tickets broke each rule, so callers can show the check
// wasn't vacuous.
const expectAgreementWithOracles = (tickets, pick, max, birthdayLimitApplies) => {
  const brokenCounts = Object.fromEntries(RULE_KEYS.map((key) => [key, 0]));
  for (const ticket of tickets) {
    const found = new Set(findBrokenRules(ticket, pick, max).map((broken) => broken.rule));
    const expected = oracleVerdicts(ticket, pick, max, birthdayLimitApplies);
    for (const key of RULE_KEYS) {
      if (found.has(key) !== expected[key]) {
        throw new Error(`${key} disagrees on ${ticket.join(" ")} (${pick}/${max})`);
      }
      if (found.has(key)) brokenCounts[key]++;
    }
  }
  return brokenCounts;
};

describe("findBrokenRules — 10k-ticket harness (spec §5 verification loop)", () => {
  it("10k generated 6/58 tickets, both switches on, break no rule", () => {
    for (let i = 0; i < ITERATIONS; i++) {
      const { picks, relaxed } = generatePick({
        pick: 6,
        max: 58,
        avoidBirthdays: true,
        avoidSequential: true,
        excludedSet: new Set(),
      });
      expect(relaxed).toEqual([]);
      expect(findBrokenRules(picks, 6, 58)).toEqual([]);
    }
  });

  describe("10k random 6/58 tickets (crypto RNG, uniform)", () => {
    const tickets = randomTickets(6, 58);

    it("agree with the independent oracles on every rule, every rule but the rare pattern exercised", () => {
      const brokenCounts = expectAgreementWithOracles(tickets, 6, 58, true);
      for (const key of RULE_KEYS.filter((k) => k !== "pattern")) {
        expect(brokenCounts[key], key).toBeGreaterThan(0);
      }
    });

    // Exact shares of all C(58, 6) combinations, by counting.
    const total = Number(combinations(58, 6));
    const allEvenShare = Number(combinations(29, 6)) / total;
    const allLowShare = Number(combinations(29, 6)) / total;
    const birthdayShare =
      [4, 5, 6].reduce(
        (sum, k) =>
          sum +
          Number(
            combinations(BIRTHDAY_RANGE_TOP, k) * combinations(58 - BIRTHDAY_RANGE_TOP, 6 - k)
          ),
        0
      ) / total;

    const shareOf = (predicate) =>
      tickets.filter((t) => findBrokenRules(t, 6, 58).some(predicate)).length / ITERATIONS;

    it.each([
      ["all even", (b) => b.rule === "parity" && b.parity === "even", allEvenShare],
      ["all odd", (b) => b.rule === "parity" && b.parity === "odd", allEvenShare],
      ["all 29 or lower", (b) => b.rule === "allLow", allLowShare],
      [`${MAX_BIRTHDAY_NUMBERS + 1}+ numbers from 1–31`, (b) => b.rule === "birthday", birthdayShare],
    ])("%s: share within 5σ of its exact value", (_, predicate, exactShare) => {
      expect(Math.abs(shareOf(predicate) - exactShare)).toBeLessThan(
        sigmaBound(exactShare, ITERATIONS)
      );
    });
  });

  it("10k random 5/20 tickets agree with the oracles; the birthday limit can't be met there, so it never shows", () => {
    const brokenCounts = expectAgreementWithOracles(randomTickets(5, 20), 5, 20, false);
    expect(brokenCounts.pattern).toBeGreaterThan(0);
    expect(brokenCounts.birthday).toBe(0);
  });
});
