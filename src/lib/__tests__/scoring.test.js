import { describe, it, expect } from "vitest";
import {
  scoreRow,
  crowdIndex,
  expectedShareGivenCoWinners,
  expectedJackpotShare,
  exceedsBirthdayLimit,
  canMeetBirthdayLimit,
} from "../scoring.js";
import { generatePick, weightedSample, randUnit } from "../generator.js";
import { PRESETS } from "../presets.js";

const ITERATIONS = 10000;
const BIRTHDAY_MAX = 31;

// Every k-combination of 1..max, visited without materializing the list.
const forEachCombination = (pick, max, visit) => {
  const combo = [];
  const walk = (start) => {
    if (combo.length === pick) return visit(combo);
    for (let n = start; n <= max; n++) {
      combo.push(n);
      walk(n + 1);
      combo.pop();
    }
  };
  walk(1);
};

const birthdayCount = (combo) => combo.filter((n) => n <= BIRTHDAY_MAX).length;

// Non-patterned representatives of a 5/40 game, indexed by birthday count.
const REPRESENTATIVES_5_40 = [
  [32, 33, 35, 38, 40],
  [7, 32, 34, 37, 40],
  [3, 20, 33, 36, 40],
  [2, 11, 25, 34, 39],
  [1, 9, 16, 30, 37],
  [4, 12, 19, 23, 31],
];

// Non-patterned representatives of 6/58, indexed by birthday count.
const REPRESENTATIVES_6_58 = [
  [32, 38, 41, 47, 52, 57],
  [12, 33, 38, 44, 51, 57],
  [3, 20, 33, 38, 49, 58],
  [2, 11, 25, 34, 43, 56],
  [1, 9, 16, 30, 37, 50],
  [4, 12, 19, 23, 31, 46],
  [1, 3, 7, 12, 21, 31],
];

describe("scoreRow — exact percentile semantics (enumeration of all 658,008 5/40 combos)", () => {
  const counts = new Array(6).fill(0);
  let crowdIndexSum = 0;
  let total = 0;
  forEachCombination(5, 40, (combo) => {
    counts[birthdayCount(combo)]++;
    crowdIndexSum += crowdIndex(combo, 5, 40);
    total++;
  });

  it("score = share of combinations more crowded (ties count half)", () => {
    REPRESENTATIVES_5_40.forEach((combo, k) => {
      expect(birthdayCount(combo)).toBe(k);
      const moreCrowded = counts.slice(k + 1).reduce((a, b) => a + b, 0);
      const expected = Math.round((100 * (moreCrowded + counts[k] / 2)) / total);
      expect(scoreRow(combo, [], 5, 40).score).toBe(expected);
    });
  });

  it("crowd index averages exactly 1 over every combination", () => {
    expect(crowdIndexSum / total).toBeCloseTo(1, 9);
  });
});

describe("scoreRow — calibration over 10k simulated draws (6/58)", () => {
  const items = Array.from({ length: 58 }, (_, i) => i + 1);
  const uniformWeights = items.map(() => 1);

  it("a uniformly random combination averages a score of 50 (5σ band)", () => {
    const scores = [];
    for (let i = 0; i < ITERATIONS; i++) {
      scores.push(scoreRow(weightedSample(items, uniformWeights, 6), [], 6, 58).score);
    }
    const mean = scores.reduce((a, b) => a + b, 0) / ITERATIONS;
    const sd = Math.sqrt(scores.reduce((a, s) => a + (s - mean) ** 2, 0) / (ITERATIONS - 1));
    expect(Math.abs(mean - 50)).toBeLessThan((5 * sd) / Math.sqrt(ITERATIONS));
  });

  it("generated picks are far less crowded than random ones", () => {
    let scoreSum = 0;
    for (let i = 0; i < ITERATIONS; i++) {
      const { picks, relaxed } = generatePick({
        pick: 6,
        max: 58,
        avoidBirthdays: true,
        avoidSequential: true,
        excludedSet: new Set(),
      });
      scoreSum += scoreRow(picks, relaxed, 6, 58).score;
    }
    expect(scoreSum / ITERATIONS).toBeGreaterThan(70);
  });
});

describe("scoreRow — crowd model shape", () => {
  it("each extra birthday-range number strictly lowers the score", () => {
    const scores = REPRESENTATIVES_6_58.map((c) => scoreRow(c, [], 6, 58).score);
    for (let k = 1; k < scores.length; k++) expect(scores[k]).toBeLessThan(scores[k - 1]);
  });

  it("applies the fitted rate ratios: ×e^0.49 per number, ×e^1.40 extra when all are 1–31", () => {
    const index = REPRESENTATIVES_6_58.map((c) => crowdIndex(c, 6, 58));
    expect(index[4] / index[3]).toBeCloseTo(Math.exp(0.49), 9);
    expect(index[6] / index[5]).toBeCloseTo(Math.exp(0.49 + 1.4), 9);
  });

  it("labels follow the score bands", () => {
    expect(scoreRow(REPRESENTATIVES_6_58[1], [], 6, 58).label).toBe("Excellent");
    expect(scoreRow(REPRESENTATIVES_6_58[6], [], 6, 58).label).toBe("Weak");
  });

  it("scores the 433-winner PCSO combination 0 — evenly spaced tickets rank last", () => {
    const { score, label, reasons } = scoreRow([9, 45, 36, 27, 18, 54], [], 6, 55);
    expect(score).toBe(0);
    expect(label).toBe("Weak");
    expect(reasons[0]).toMatch(/evenly spaced/);
  });

  it("scores the combination, not how it was generated", () => {
    const picks = [12, 33, 38, 44, 51, 57];
    const clean = scoreRow(picks, [], 6, 58);
    const relaxed = scoreRow(picks, ["digit", "spread"], 6, 58);
    expect(relaxed.score).toBe(clean.score);
    expect(relaxed.reasons.at(-1)).toMatch(/loosened rules \(digit, spread\)/);
  });

  it("rates every non-patterned combination as average when the whole game is 1–31", () => {
    expect(scoreRow([1, 5, 11, 14, 20], [], 5, 20).score).toBe(50);
    expect(scoreRow([2, 3, 9, 17, 19], [], 5, 20).score).toBe(50);
  });
});

const POISSON_SERIES_TERMS = 200;

// K ~ Poisson(mean) from crypto-backed uniforms (Knuth's product method).
const samplePoisson = (mean) => {
  const threshold = Math.exp(-mean);
  let count = -1;
  let product = 1;
  do {
    count++;
    product *= randUnit();
  } while (product > threshold);
  return count;
};

// E[1 / (1 + K)] summed term by term over the Poisson probabilities: an
// independent route to the closed form.
const shareByPoissonSeries = (mean) => {
  let probability = Math.exp(-mean);
  let share = probability;
  for (let k = 1; k < POISSON_SERIES_TERMS; k++) {
    probability *= mean / k;
    share += probability / (k + 1);
  }
  return share;
};

describe("expected jackpot share — what a ticket keeps if it wins", () => {
  const winnersPerDraw6_58 = PRESETS["6/58"].jackpotWinnersPerDraw;

  it("matches the Poisson series exactly, and keeps everything when no one else plays it", () => {
    for (const mean of [1e-9, 0.01, winnersPerDraw6_58, 0.5, 2, 10]) {
      expect(expectedShareGivenCoWinners(mean)).toBeCloseTo(shareByPoissonSeries(mean), 12);
    }
    expect(expectedShareGivenCoWinners(0)).toBe(1);
  });

  it("matches 10k simulated jackpot splits (5σ band)", () => {
    for (const mean of [0.45, 2]) {
      const shares = Array.from({ length: ITERATIONS }, () => 1 / (1 + samplePoisson(mean)));
      const average = shares.reduce((a, b) => a + b, 0) / ITERATIONS;
      const sd = Math.sqrt(
        shares.reduce((a, s) => a + (s - average) ** 2, 0) / (ITERATIONS - 1)
      );
      expect(Math.abs(average - expectedShareGivenCoWinners(mean))).toBeLessThan(
        (5 * sd) / Math.sqrt(ITERATIONS)
      );
    }
  });

  it("6/58 on an average draw: 0 birthday numbers keep 99.70%, 2 keep 99.21%, all six 80.31%", () => {
    const shareFor = (ticket) => expectedJackpotShare(ticket, 6, 58, winnersPerDraw6_58);
    expect(shareFor(REPRESENTATIVES_6_58[0])).toBeCloseTo(0.997, 4);
    expect(shareFor(REPRESENTATIVES_6_58[2])).toBeCloseTo(0.9921, 4);
    expect(shareFor(REPRESENTATIVES_6_58[6])).toBeCloseTo(0.8031, 4);
  });

  it("each extra birthday-range number keeps strictly less, always within (0, 1]", () => {
    const shares = REPRESENTATIVES_6_58.map((t) =>
      expectedJackpotShare(t, 6, 58, winnersPerDraw6_58)
    );
    for (let k = 1; k < shares.length; k++) expect(shares[k]).toBeLessThan(shares[k - 1]);
    for (const share of shares) {
      expect(share).toBeGreaterThan(0);
      expect(share).toBeLessThanOrEqual(1);
    }
  });

  it("is unknown without winner data, and for evenly spaced tickets (off the model's scale)", () => {
    expect(expectedJackpotShare(REPRESENTATIVES_6_58[2], 6, 58, undefined)).toBeNull();
    expect(
      expectedJackpotShare([9, 18, 27, 36, 45, 54], 6, 55, PRESETS["6/55"].jackpotWinnersPerDraw)
    ).toBeNull();
  });

  it("only the games with real winner data carry a winners-per-draw rate", () => {
    expect(PRESETS["6/58"].jackpotWinnersPerDraw).toBeCloseTo(62 / 1556, 12);
    expect(PRESETS["6/55"].jackpotWinnersPerDraw).toBeCloseTo(75 / 1572, 12);
    for (const key of ["6/49", "6/45", "6/42", "custom"]) {
      expect(PRESETS[key].jackpotWinnersPerDraw).toBeUndefined();
    }
  });
});

describe("exceedsBirthdayLimit — the generator's birthday-range limit (spec §5)", () => {
  it.each([
    ["three from 1–31, with 31 the top of the range", [5, 12, 31, 32, 40, 58], false],
    ["four from 1–31", [5, 12, 30, 31, 40, 58], true],
    ["none from 1–31, with 32 just above the range", [32, 33, 40, 45, 51, 58], false],
    ["all six from 1–31", [1, 9, 17, 23, 30, 31], true],
  ])("%s", (_, picks, expected) => {
    expect(exceedsBirthdayLimit(picks)).toBe(expected);
  });

  it("on 6/58 it rejects exactly the Weak band, for 0 to 6 numbers from 1–31", () => {
    const ticketsByBirthdayCount = [
      [32, 35, 41, 46, 52, 58],
      [7, 35, 41, 46, 52, 58],
      [7, 19, 41, 46, 52, 58],
      [7, 19, 26, 46, 52, 58],
      [7, 19, 26, 30, 52, 58],
      [7, 19, 26, 30, 31, 58],
      [3, 7, 19, 26, 30, 31],
    ];
    for (const ticket of ticketsByBirthdayCount) {
      const isWeak = scoreRow(ticket, [], 6, 58).label === "Weak";
      expect(isWeak).toBe(exceedsBirthdayLimit(ticket));
    }
  });
});

describe("canMeetBirthdayLimit — enough numbers above 31 to fill the rest of a ticket", () => {
  it.each([
    ["6/58 has 27 numbers above 31", 6, 58, true],
    ["6/34 has exactly the 3 it needs", 6, 34, true],
    ["6/33 has 2 of the 3 it needs", 6, 33, false],
    ["6/30 has none", 6, 30, false],
    ["3/20 can't exceed 3 numbers from 1–31 at all", 3, 20, true],
  ])("%s", (_, pick, max, expected) => {
    expect(canMeetBirthdayLimit(pick, max)).toBe(expected);
  });
});
