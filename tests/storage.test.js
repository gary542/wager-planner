import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { STORAGE_KEY, loadState, saveState, getDay, setDay } from "../js/storage.js";
import { toIsoDate } from "../js/dates.js";
import { createMatch } from "../js/model.js";

function memoryStorage() {
  const data = new Map();
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
  };
}

describe("storage", () => {
  let storage;

  beforeEach(() => {
    storage = memoryStorage();
  });

  it("seeds a labelled sample day on first load", () => {
    const state = loadState(storage);
    const today = toIsoDate();
    const day = getDay(state, today);
    assert.equal(state.selectedDate, today);
    assert.equal(day.isSample, true);
    assert.ok(day.templates[0].matches.length >= 3);
    assert.ok(day.unusedMatches.length >= 1);
    assert.ok(storage.getItem(STORAGE_KEY));
  });

  it("round-trips matches and on/off state", () => {
    const state = loadState(storage);
    const today = toIsoDate();
    const custom = createMatch({
      kickoff: "15:00",
      home: "Paper Town",
      away: "Pen Athletic",
      league: "Sample League",
      outcomes: { W: true, D: false, L: true },
    });
    setDay(state, today, {
      isSample: false,
      unusedMatches: [],
      templates: [{ id: "t1", name: "Template 1", matches: [custom] }],
      activeTemplateId: "t1",
    });
    saveState(storage, state);

    const reloaded = loadState(storage);
    const day = getDay(reloaded, today);
    assert.equal(day.isSample, false);
    assert.equal(day.templates[0].matches.length, 1);
    assert.equal(day.templates[0].matches[0].home, "Paper Town");
    assert.deepEqual(day.templates[0].matches[0].outcomes, { W: true, D: false, L: true });
  });

  it("does not re-seed a day the user has cleared", () => {
    const state = loadState(storage);
    const today = toIsoDate();
    setDay(state, today, {
      isSample: false,
      unusedMatches: [],
      templates: [{ id: "t1", name: "Template 1", matches: [] }],
      activeTemplateId: "t1",
    });
    saveState(storage, state);

    const reloaded = loadState(storage);
    assert.equal(getDay(reloaded, today).templates[0].matches.length, 0);
    assert.equal(getDay(reloaded, today).isSample, false);
  });
});
