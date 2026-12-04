import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadDraws, saveDraws } from "../storage.js";

const ULTRA_LOTTO_DRAWS_KEY = "lotto-loaded-draws:6-58";

const createMemoryStorage = () => {
  const items = new Map();
  return {
    getItem: (key) => (items.has(key) ? items.get(key) : null),
    setItem: (key, value) => {
      items.set(key, String(value));
    },
  };
};

const createFullStorage = () => ({
  getItem: () => null,
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
});

const noDraws = { fileName: "", draws: [], winners: [] };

const uploadedFile = {
  fileName: "6-58.txt",
  draws: [
    [5, 10, 12, 24, 26, 49],
    [3, 5, 8, 33, 35, 38],
  ],
  winners: [1, 0],
};

const demoData = {
  fileName: "demo-6-58.txt",
  draws: [
    [5, 10, 12, 24, 26, 49],
    [3, 5, 8, 33, 35, 38],
  ],
  winners: [],
};

const grandLottoFile = {
  fileName: "6-55.txt",
  draws: [[1, 9, 17, 40, 44, 55]],
  winners: [null],
};

beforeEach(() => {
  vi.stubGlobal("localStorage", createMemoryStorage());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("loadDraws / saveDraws — loaded draws remembered per game", () => {
  it("loads no draws when nothing is saved for the game", () => {
    expect(loadDraws(6, 58)).toEqual(noDraws);
  });

  it("saves under lotto-loaded-draws:{pick}-{max} and loads the same file back", () => {
    saveDraws(6, 58, uploadedFile);
    expect(localStorage.getItem(ULTRA_LOTTO_DRAWS_KEY)).not.toBeNull();
    expect(loadDraws(6, 58)).toEqual(uploadedFile);
  });

  it("loads demo data back, which has no winner column", () => {
    saveDraws(6, 58, demoData);
    expect(loadDraws(6, 58)).toEqual(demoData);
  });

  it("keeps each game's draws apart", () => {
    saveDraws(6, 58, uploadedFile);
    expect(loadDraws(6, 55)).toEqual(noDraws);

    saveDraws(6, 55, grandLottoFile);
    expect(loadDraws(6, 58)).toEqual(uploadedFile);
    expect(loadDraws(6, 55)).toEqual(grandLottoFile);
  });

  it("loads no draws after Clear saves an empty record", () => {
    saveDraws(6, 58, uploadedFile);
    saveDraws(6, 58, noDraws);
    expect(loadDraws(6, 58)).toEqual(noDraws);
  });

  it.each([
    [
      "one draw with a number above the game's max",
      { ...uploadedFile, draws: [[5, 10, 12, 24, 26, 49], [3, 5, 8, 33, 35, 59]] },
    ],
    ["a zero", { ...uploadedFile, draws: [[0, 10, 12, 24, 26, 49], [3, 5, 8, 33, 35, 38]] }],
    ["five numbers in a draw", { ...uploadedFile, draws: [[5, 10, 12, 24, 26], [3, 5, 8, 33, 35, 38]] }],
    ["a repeated number", { ...uploadedFile, draws: [[5, 5, 12, 24, 26, 49], [3, 5, 8, 33, 35, 38]] }],
    ["a number saved as text", { ...uploadedFile, draws: [[5, 10, 12, 24, 26, "49"], [3, 5, 8, 33, 35, 38]] }],
    ["a fractional number", { ...uploadedFile, draws: [[5, 10, 12, 24, 26, 49.5], [3, 5, 8, 33, 35, 38]] }],
    ["winner counts that don't line up with the draws", { ...uploadedFile, winners: [1] }],
    ["a negative winner count", { ...uploadedFile, winners: [1, -1] }],
    ["a fractional winner count", { ...uploadedFile, winners: [1, 0.5] }],
    ["a file name that isn't text", { ...uploadedFile, fileName: 42 }],
    ["draws that aren't a list", { ...uploadedFile, draws: "5-10-12-24-26-49" }],
    ["winners that aren't a list", { ...uploadedFile, winners: null }],
    ["a list instead of a record", uploadedFile.draws],
  ])("loads no draws, never part of a history, when the saved record has %s", (_, record) => {
    localStorage.setItem(ULTRA_LOTTO_DRAWS_KEY, JSON.stringify(record));
    expect(loadDraws(6, 58)).toEqual(noDraws);
  });

  it("loads no draws when the saved text isn't JSON", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    localStorage.setItem(ULTRA_LOTTO_DRAWS_KEY, "{not json");
    expect(loadDraws(6, 58)).toEqual(noDraws);
  });

  it("logs and carries on when the browser refuses to save", () => {
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("localStorage", createFullStorage());
    expect(() => saveDraws(6, 58, uploadedFile)).not.toThrow();
    expect(logError).toHaveBeenCalled();
  });
});
