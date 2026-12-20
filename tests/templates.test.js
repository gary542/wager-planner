import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createMatch, createSampleDay, createSampleUnusedMatches } from "../js/model.js";
import { analysePairLimits } from "../js/pairLimits.js";
import {
  addUnusedMatch,
  exchangeMatch,
  migrateDay,
  unusedMatchesForDay,
} from "../js/templates.js";
import { STORAGE_KEY, loadState, saveState, getDay, setDay } from "../js/storage.js";
import { toIsoDate } from "../js/dates.js";

function memoryStorage(initial) {
  const data = new Map(initial ? Object.entries(initial) : []);
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
  };
}

function dayFromSample() {
  return migrateDay(createSampleDay(), { sampleUnused: createSampleUnusedMatches() });
}

describe("migrateDay", () => {
  it("turns a stage 1/2 match list into Template 1 and keeps on/off choices", () => {
    const saved = createMatch({
      kickoff: "15:00",
      home: "Paper Town",
      away: "Pen Athletic",
      outcomes: { W: true, D: false, L: true },
    });
    const day = migrateDay({ isSample: false, matches: [saved] });
    assert.equal(day.templates.length, 1);
    assert.equal(day.templates[0].name, "Template 1");
    assert.equal(day.templates[0].matches[0].home, "Paper Town");
    assert.deepEqual(day.templates[0].matches[0].outcomes, { W: true, D: false, L: true });
    assert.equal(day.unusedMatches.length, 0);
  });
});

describe("exchangeMatch", () => {
  it("keeps Template 1 unchanged and creates Template 2", () => {
    const day = dayFromSample();
    const template1 = day.templates[0];
    const outgoing = template1.matches[0];
    const incoming = day.unusedMatches[0];
    const before = JSON.stringify(template1.matches);

    const next = exchangeMatch(day, template1.id, outgoing.id, incoming.id);

    assert.equal(next.templates.length, 2);
    assert.equal(JSON.stringify(next.templates[0].matches), before);
    assert.equal(next.templates[1].name, "Template 2");
    assert.equal(next.templates[1].matches.some((match) => match.id === outgoing.id), false);
    assert.equal(next.templates[1].matches.some((match) => match.id === incoming.id), true);
  });

  it("starts the incoming match with W, D and L on", () => {
    const day = dayFromSample();
    const incoming = day.unusedMatches[0];
    incoming.outcomes = { W: true, D: false, L: false };
    const next = exchangeMatch(day, day.templates[0].id, day.templates[0].matches[0].id, incoming.id);
    const broughtIn = next.templates[1].matches.find((match) => match.id === incoming.id);
    assert.deepEqual(broughtIn.outcomes, { W: true, D: true, L: true });
  });

  it("removes the incoming match from the unused pool", () => {
    const day = dayFromSample();
    const incoming = day.unusedMatches[0];
    const next = exchangeMatch(day, day.templates[0].id, day.templates[0].matches[1].id, incoming.id);
    assert.equal(unusedMatchesForDay(next).some((match) => match.id === incoming.id), false);
    assert.equal(next.unusedMatches.length, day.unusedMatches.length - 1);
  });

  it("leaves the swapped-out match in Template 1, so it is not unused", () => {
    const day = dayFromSample();
    const outgoing = day.templates[0].matches[0];
    const next = exchangeMatch(day, day.templates[0].id, outgoing.id, day.unusedMatches[0].id);
    assert.equal(next.templates[0].matches.some((match) => match.id === outgoing.id), true);
    assert.equal(unusedMatchesForDay(next).some((match) => match.id === outgoing.id), false);
  });

  it("applies over-limit pair marking to Template 2", () => {
    const day = dayFromSample();
    const next = exchangeMatch(day, day.templates[0].id, day.templates[0].matches[0].id, day.unusedMatches[0].id);
    const analysis = analysePairLimits(next.templates[1].matches);
    assert.ok(analysis.pairCount > 0);
    assert.ok(analysis.markedKeys.size > 0);
  });

  it("can exchange again from Template 2 to make Template 3", () => {
    let day = dayFromSample();
    day = exchangeMatch(day, day.templates[0].id, day.templates[0].matches[0].id, day.unusedMatches[0].id);
    const template2 = day.templates[1];
    const onlyInTemplate2 = template2.matches.find(
      (match) => !day.templates[0].matches.some((item) => item.id === match.id),
    );
    day = addUnusedMatch(day, {
      kickoff: "20:30",
      home: "Late Sample",
      away: "Night Demo",
      league: "Sample unused",
    });
    const incoming = day.unusedMatches.find((match) => match.home === "Late Sample");
    const next = exchangeMatch(day, template2.id, onlyInTemplate2.id, incoming.id);
    assert.equal(next.templates.length, 3);
    assert.equal(next.templates[2].name, "Template 3");
    assert.equal(next.templates[1].matches.some((match) => match.id === onlyInTemplate2.id), true);
    assert.equal(next.templates[2].matches.some((match) => match.id === onlyInTemplate2.id), false);
    assert.equal(unusedMatchesForDay(next).some((match) => match.id === onlyInTemplate2.id), false);
    assert.equal(unusedMatchesForDay(next).some((match) => match.id === incoming.id), false);
  });
});

describe("template persistence", () => {
  it("round-trips templates and unused matches", () => {
    const storage = memoryStorage();
    const state = loadState(storage);
    const today = toIsoDate();
    let day = getDay(state, today);
    day = exchangeMatch(day, day.templates[0].id, day.templates[0].matches[0].id, day.unusedMatches[0].id);
    setDay(state, today, day);
    saveState(storage, state);

    const reloaded = getDay(loadState(storage), today);
    assert.equal(reloaded.templates.length, 2);
    assert.equal(reloaded.templates[1].name, "Template 2");
    assert.equal(reloaded.unusedMatches.length, day.unusedMatches.length);
  });

  it("migrates a saved stage 2 day without losing matches or toggles", () => {
    const today = toIsoDate();
    const storage = memoryStorage({
      [STORAGE_KEY]: JSON.stringify({
        version: 1,
        selectedDate: today,
        days: {
          [today]: {
            isSample: false,
            matches: [
              {
                id: "kept-1",
                kickoff: "15:00",
                home: "Paper Town",
                away: "Pen Athletic",
                league: "Sample League",
                outcomes: { W: false, D: true, L: true },
              },
            ],
          },
        },
      }),
    });

    const day = getDay(loadState(storage), today);
    assert.equal(day.templates.length, 1);
    assert.equal(day.templates[0].matches[0].id, "kept-1");
    assert.deepEqual(day.templates[0].matches[0].outcomes, { W: false, D: true, L: true });
  });
});
