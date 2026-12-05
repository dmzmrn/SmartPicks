import { sumStats } from "./stats.js";

// The generator's ticket rules (spec §5 — CLAUDE.md §5). The filter cascade in
// generator.js and the Check tab both judge tickets with these, so a ticket
// can never pass one and fail the other.
const SUM_WINDOW_SIGMAS_BELOW_MEAN = 1.5;
const SUM_WINDOW_SIGMAS_ABOVE_MEAN = 2.75;
const MIN_SPREAD_SHARE_OF_MAX = 0.4;
const LONGEST_ALLOWED_RUN = 2;
const MOST_ALLOWED_SHARING_A_LAST_DIGIT = 3;

export const sumOf = (picks) => picks.reduce((total, n) => total + n, 0);

// Asymmetric because the public's picks skew low.
export const sumWindow = (pick, max) => {
  const { mean, stddev } = sumStats(pick, max);
  return {
    low: mean - SUM_WINDOW_SIGMAS_BELOW_MEAN * stddev,
    high: mean + SUM_WINDOW_SIGMAS_ABOVE_MEAN * stddev,
  };
};

export const isOutsideSumWindow = (sum, { low, high }) => sum < low || sum > high;

export const countEven = (picks) => picks.filter((n) => n % 2 === 0).length;

export const isAllOneParity = (picks) => {
  const evenCount = countEven(picks);
  return evenCount === 0 || evenCount === picks.length;
};

// "Low" is the bottom half of the game: 1–29 on 6/58.
const countLow = (picks, max) => picks.filter((n) => n <= max / 2).length;

export const isAllLow = (picks, max) => countLow(picks, max) === picks.length;

export const isAllHigh = (picks, max) => countLow(picks, max) === 0;

export const minimumSpread = (max) => Math.floor(MIN_SPREAD_SHARE_OF_MAX * max);

export const spreadOf = (sorted) => sorted[sorted.length - 1] - sorted[0];

export const hasNarrowSpread = (sorted, max) => spreadOf(sorted) < minimumSpread(max);

// The longest run of consecutive integers in sorted picks, e.g.
// [11, 12, 13, 40] → { start: 11, length: 3 }.
export const longestConsecutiveRun = (sorted) => {
  let longest = { start: sorted[0], length: 1 };
  let runStart = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] !== sorted[i - 1] + 1) runStart = sorted[i];
    const length = sorted[i] - runStart + 1;
    if (length > longest.length) longest = { start: runStart, length };
  }
  return longest;
};

export const hasConsecutiveRun = (sorted) =>
  longestConsecutiveRun(sorted).length > LONGEST_ALLOWED_RUN;

// The last digit (0–9) the most picks end in, and how many end in it.
export const mostCommonLastDigit = (picks) => {
  const counts = new Array(10).fill(0);
  for (const n of picks) counts[n % 10]++;
  const count = Math.max(...counts);
  return { digit: counts.indexOf(count), count };
};

export const hasDigitRepeat = (picks) =>
  mostCommonLastDigit(picks).count > MOST_ALLOWED_SHARING_A_LAST_DIGIT;
