import { hasArithmeticPattern } from "./patterns.js";
import {
  hasConsecutiveRun,
  hasDigitRepeat,
  hasNarrowSpread,
  isAllHigh,
  isAllLow,
  isAllOneParity,
  isOutsideSumWindow,
  sumOf,
  sumWindow,
} from "./rules.js";
import { canMeetBirthdayLimit, exceedsBirthdayLimit } from "./scoring.js";

export const randUnit = () => {
  // Spec §5: cryptographically secure randomness only — no Math.random fallback.
  if (typeof crypto === "undefined" || !crypto.getRandomValues) {
    throw new Error(
      "crypto.getRandomValues is unavailable; secure randomness is required."
    );
  }
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 0x100000000;
};

export const weightedSample = (items, weights, k) => {
  const keyed = items.map((item, i) => {
    const w = weights[i];
    if (w <= 0) return { item, key: -Infinity };
    let u = randUnit();
    if (u <= 0) u = Number.MIN_VALUE;
    return { item, key: Math.log(u) / w };
  });
  keyed.sort((a, b) => b.key - a.key);
  return keyed.slice(0, k).map((x) => x.item);
};

const buildWeights = (max, avoidBirthdays) => {
  const w = new Array(max);
  for (let i = 0; i < max; i++) {
    const n = i + 1;
    if (!avoidBirthdays) {
      w[i] = 1.0;
    } else if (n <= 12) w[i] = 0.18;
    else if (n <= 31) w[i] = 0.40;
    else w[i] = 1.0;
  }
  return w;
};

// The birthday-range limit drops first: a game whose numbers all sit in 1–31
// can't meet it, and dropping it must not take the other filters with it.
// The arithmetic-pattern filter drops last: evenly spaced tickets are the
// most-shared combinations on record (see patterns.js).
const FILTER_DROP_ORDER = ["birthday", "digit", "spread", "consecutive", "sum", "pattern"];
const ATTEMPT_BUDGET = 1000;

const passesFilters = ({
  picks,
  max,
  pick,
  avoidBirthdays,
  avoidSequential,
  excludedSet,
  active,
}) => {
  const sorted = [...picks].sort((a, b) => a - b);

  if (excludedSet.has(sorted.join("-"))) return false;
  if (isAllOneParity(sorted)) return false;
  if (isAllLow(sorted, max)) return false;
  if (!avoidBirthdays && isAllHigh(sorted, max)) return false;

  if (active.birthday && exceedsBirthdayLimit(sorted)) return false;
  if (active.sum && isOutsideSumWindow(sumOf(sorted), sumWindow(pick, max))) return false;
  if (active.spread && hasNarrowSpread(sorted, max)) return false;
  if (active.digit && hasDigitRepeat(sorted)) return false;
  if (active.consecutive && avoidSequential && hasConsecutiveRun(sorted)) {
    return false;
  }
  if (active.pattern && hasArithmeticPattern(sorted)) return false;

  return true;
};

export const generatePick = ({
  pick,
  max,
  avoidBirthdays,
  avoidSequential,
  excludedSet,
}) => {
  if (pick > max) return null;

  const items = Array.from({ length: max }, (_, i) => i + 1);
  const weights = buildWeights(max, avoidBirthdays);

  // The birthday-range limit applies only with the toggle on. On a game that
  // can't meet it, it starts out dropped: being first in FILTER_DROP_ORDER,
  // that means starting at stage 1, with no attempts spent on it.
  const birthdayLimitApplies = avoidBirthdays && canMeetBirthdayLimit(pick, max);
  const active = {
    birthday: birthdayLimitApplies,
    sum: true,
    spread: true,
    digit: true,
    consecutive: true,
    pattern: true,
  };
  const relaxed = avoidBirthdays && !birthdayLimitApplies ? ["birthday"] : [];
  const firstStage = birthdayLimitApplies ? 0 : 1;

  for (let stage = firstStage; stage <= FILTER_DROP_ORDER.length; stage++) {
    for (let attempt = 0; attempt < ATTEMPT_BUDGET; attempt++) {
      const sample = weightedSample(items, weights, pick);
      if (
        passesFilters({
          picks: sample,
          max,
          pick,
          avoidBirthdays,
          avoidSequential,
          excludedSet,
          active,
        })
      ) {
        const reportedRelaxed = relaxed.filter(
          (r) => !(r === "consecutive" && !avoidSequential)
        );
        return { picks: [...sample].sort((a, b) => a - b), relaxed: reportedRelaxed };
      }
    }
    const next = FILTER_DROP_ORDER[stage];
    if (!next) break;
    active[next] = false;
    relaxed.push(next);
  }

  return null;
};

export const generateMany = ({
  count,
  pick,
  max,
  avoidBirthdays,
  avoidSequential,
  excludedSet,
}) => {
  const results = [];
  const allRelaxed = new Set();
  // Rows already produced in this batch are excluded from subsequent draws so
  // a single batch can never contain the same combination twice.
  const batchExcludedSet = new Set(excludedSet);
  for (let i = 0; i < count; i++) {
    const r = generatePick({
      pick,
      max,
      avoidBirthdays,
      avoidSequential,
      excludedSet: batchExcludedSet,
    });
    if (r) {
      results.push(r);
      batchExcludedSet.add(r.picks.join("-"));
      r.relaxed.forEach((x) => allRelaxed.add(x));
    }
  }
  return { results, relaxed: [...allRelaxed] };
};
