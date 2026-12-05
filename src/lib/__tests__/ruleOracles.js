import { sumStats } from "../stats.js";

// Independent re-implementations of every spec §5 constraint, shared by the
// test harnesses. These must NOT import from generator.js or rules.js — they
// are the harness's second opinion.

export const checkNoConsecutiveRun = (sorted) => {
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    run = sorted[i] === sorted[i - 1] + 1 ? run + 1 : 1;
    if (run >= 3) return false;
  }
  return true;
};

export const checkSumWindow = (sorted, pick, max) => {
  const sum = sorted.reduce((a, b) => a + b, 0);
  const { mean, stddev } = sumStats(pick, max);
  return sum >= mean - 1.5 * stddev && sum <= mean + 2.75 * stddev;
};

export const checkSpread = (sorted, max) =>
  sorted[sorted.length - 1] - sorted[0] >= Math.floor(0.4 * max);

export const checkDigitDiversity = (sorted) => {
  const counts = new Array(10).fill(0);
  for (const n of sorted) counts[n % 10]++;
  return counts.every((c) => c < 4);
};

export const checkMixedParity = (sorted) => {
  const even = sorted.filter((n) => n % 2 === 0).length;
  return even !== 0 && even !== sorted.length;
};

export const checkNotAllLow = (sorted, max) => sorted.some((n) => n > max / 2);

export const checkParityAndRange = (sorted, max, avoidBirthdays) => {
  const low = sorted.filter((n) => n <= max / 2).length;
  if (!checkMixedParity(sorted)) return false;
  if (!checkNotAllLow(sorted, max)) return false;
  if (!avoidBirthdays && low === 0) return false;
  return true;
};

export const subsetsOfSize = (arr, size, start = 0) => {
  if (size === 0) return [[]];
  const out = [];
  for (let i = start; i <= arr.length - size; i++) {
    for (const rest of subsetsOfSize(arr, size - 1, i + 1)) out.push([arr[i], ...rest]);
  }
  return out;
};

// With birthday weights on, at most 3 numbers may come from 1–31.
export const BIRTHDAY_RANGE_TOP = 31;
export const MAX_BIRTHDAY_NUMBERS = 3;

export const checkBirthdayLimit = (sorted) =>
  sorted.filter((n) => n <= BIRTHDAY_RANGE_TOP).length <= MAX_BIRTHDAY_NUMBERS;

// No subset of max(4, pick − 1) numbers may be evenly spaced.
export const checkNoArithmeticPattern = (sorted) => {
  if (sorted.length < 4) return true;
  const patternLength = Math.max(4, sorted.length - 1);
  return !subsetsOfSize(sorted, patternLength).some((s) =>
    s.every((v, i) => i < 2 || v - s[i - 1] === s[1] - s[0])
  );
};
