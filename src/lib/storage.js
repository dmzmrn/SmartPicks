import { gameKey } from "./presets.js";

export const storageKeys = (pick, max) => {
  const k = gameKey(pick, max);
  return {
    excluded: `lotto-excluded-combos:${k}`,
    settings: `lotto-exclusion-settings:${k}`,
    history: `lotto-generation-history:${k}`,
    draws: `lotto-loaded-draws:${k}`,
  };
};

const safeRead = (key) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.error("storage read failed", key, err);
    return null;
  }
};

const safeWrite = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.error("storage write failed", key, err);
  }
};

export const loadExcluded = (pick, max) => {
  const data = safeRead(storageKeys(pick, max).excluded);
  if (!Array.isArray(data)) return [];
  return data.filter(
    (combo) =>
      Array.isArray(combo) &&
      combo.length === pick &&
      combo.every((n) => Number.isInteger(n) && n >= 1 && n <= max)
  );
};

export const saveExcluded = (pick, max, list) => {
  safeWrite(storageKeys(pick, max).excluded, list);
};

const DEFAULT_SETTINGS = { mode: "off", recentN: 50 };

export const loadSettings = (pick, max) => {
  const data = safeRead(storageKeys(pick, max).settings);
  if (!data || typeof data !== "object") return { ...DEFAULT_SETTINGS };
  const mode = ["off", "all-time", "recent"].includes(data.mode)
    ? data.mode
    : DEFAULT_SETTINGS.mode;
  const recentN = Number.isFinite(data.recentN)
    ? clampRecentN(data.recentN)
    : DEFAULT_SETTINGS.recentN;
  return { mode, recentN };
};

export const saveSettings = (pick, max, settings) => {
  safeWrite(storageKeys(pick, max).settings, settings);
};

export const clampRecentN = (n) => {
  const v = Math.floor(Number(n) || 50);
  return Math.max(10, Math.min(500, v));
};

export const HISTORY_LIMIT = 1000;

export const loadHistory = (pick, max) => {
  const data = safeRead(storageKeys(pick, max).history);
  if (!Array.isArray(data)) return [];
  return data.filter(
    (entry) =>
      entry &&
      typeof entry === "object" &&
      Number.isFinite(entry.ts) &&
      Array.isArray(entry.picks) &&
      entry.picks.length === pick &&
      entry.picks.every((n) => Number.isInteger(n) && n >= 1 && n <= max) &&
      Array.isArray(entry.relaxed)
  );
};

export const saveHistory = (pick, max, list) => {
  safeWrite(storageKeys(pick, max).history, list.slice(-HISTORY_LIMIT));
};

const noDraws = () => ({ fileName: "", draws: [], winners: [] });

const isValidDraw = (draw, pick, max) =>
  Array.isArray(draw) &&
  draw.length === pick &&
  new Set(draw).size === pick &&
  draw.every((n) => Number.isInteger(n) && n >= 1 && n <= max);

const isValidWinnerCount = (count) =>
  count === null || (Number.isInteger(count) && count >= 0);

// Demo data has no winner column, so winners is either empty or one per draw.
const winnersMatchDraws = ({ draws, winners }) =>
  winners.length === 0 || winners.length === draws.length;

const isValidDrawsRecord = (record, pick, max) =>
  Boolean(record) &&
  typeof record.fileName === "string" &&
  Array.isArray(record.draws) &&
  Array.isArray(record.winners) &&
  winnersMatchDraws(record) &&
  record.draws.every((draw) => isValidDraw(draw, pick, max)) &&
  record.winners.every(isValidWinnerCount);

// All or nothing: a damaged record loads as no draws, never as part of a history.
export const loadDraws = (pick, max) => {
  const record = safeRead(storageKeys(pick, max).draws);
  return isValidDrawsRecord(record, pick, max) ? record : noDraws();
};

export const saveDraws = (pick, max, record) => {
  safeWrite(storageKeys(pick, max).draws, record);
};
