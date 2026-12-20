import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createMatch } from "../js/model.js";
import {
  parseOdds,
  permutationOddsTotal,
  formatPermutationOdds,
} from "../js/odds.js";
import { migrateDay, toggleTemplateOutcome, updateMatchOdds, exchangeMatch } from "../js/templates.js";
import { loadState, saveState, getDay, setDay } from "../js/storage.js";
import { toIsoDate } from "../js/dates.js";

function memoryStorage() {
  const data = new Map();
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
  };
}

function matchWithOdds(home, odds, outcomes) {
  return createMatch({
    kickoff: "15:00",
    home,
    away: "Demo",
    odds,
    outcomes,
  });
}

describe("parseOdds", () => {
  it("accepts decimal odds", () => {
    assert.equal(parseOdds("1.85"), 1.85);
    assert.equal(parseOdds("2.40"), 2.4);
  });

  it("converts fractional odds to decimal", () => {
    assert.equal(parseOdds("5/2"), 3.5);
  });

  it("treats blank odds as missing", () => {
    assert.equal(parseOdds(""), null);
    assert.equal(parseOdds("   "), null);
  });
});

describe("permutationOddsTotal", () => {
  it("adds the odds of the outcomes in a permutation", () => {
    const matches = [
      matchWithOdds("A", { W: "1.85", D: "3.20", L: "4.00" }),
      matchWithOdds("B", { W: "2.10", D: "3.00", L: "2.40" }),
    ];
    const total = permutationOddsTotal(matches, ["W", "L"]);
    assert.equal(total.complete, true);
    assert.equal(total.sum, 1.85 + 2.4);
    assert.equal(formatPermutationOdds(total), "Total odds: 4.25");
  });

  it("marks the total incomplete when any outcome has no odds", () => {
    const matches = [
      matchWithOdds("A", { W: "1.85", D: "", L: "4.00" }),
      matchWithOdds("B", { W: "2.10", D: "3.00", L: "2.40" }),
    ];
    const total = permutationOddsTotal(matches, ["D", "W"]);
    assert.equal(total.complete, false);
    assert.equal(total.sum, null);
    assert.equal(formatPermutationOdds(total), "Total odds: incomplete");
  });

  it("does not treat a blank as zero", () => {
    const matches = [
      matchWithOdds("A", { W: "", D: "3.20", L: "4.00" }),
      matchWithOdds("B", { W: "2.00", D: "3.00", L: "2.40" }),
    ];
    const total = permutationOddsTotal(matches, ["W", "W"]);
    assert.notEqual(total.sum, 2);
    assert.equal(total.complete, false);
  });
});

describe("odds persistence and toggles", () => {
  it("keeps odds when an outcome is toggled off and on", () => {
    let day = migrateDay({
      isSample: false,
      matches: [matchWithOdds("Paper Town", { W: "1.90", D: "3.10", L: "4.20" })],
    });
    const matchId = day.templates[0].matches[0].id;
    day = toggleTemplateOutcome(day, day.templates[0].id, matchId, "D");
    assert.equal(day.templates[0].matches[0].outcomes.D, false);
    assert.equal(day.templates[0].matches[0].odds.D, "3.10");
    day = toggleTemplateOutcome(day, day.templates[0].id, matchId, "D");
    assert.equal(day.templates[0].matches[0].outcomes.D, true);
    assert.equal(day.templates[0].matches[0].odds.W, "1.90");
  });

  it("shares a match's odds across templates", () => {
    let day = migrateDay({
      isSample: false,
      matches: [
        matchWithOdds("Paper Town", { W: "1.90", D: "3.10", L: "4.20" }),
        matchWithOdds("Pen Athletic", { W: "2.00", D: "3.00", L: "3.50" }),
      ],
      unusedMatches: [matchWithOdds("Bench Sample", { W: "", D: "", L: "" })],
    });
    day = updateMatchOdds(day, day.templates[0].matches[0].id, "W", "1.95");
    day = exchangeMatch(
      day,
      day.templates[0].id,
      day.templates[0].matches[1].id,
      day.unusedMatches[0].id,
    );
    const sharedId = day.templates[0].matches.find((match) => match.home === "Paper Town").id;
    assert.equal(day.templates[0].matches.find((match) => match.id === sharedId).odds.W, "1.95");
    assert.equal(day.templates[1].matches.find((match) => match.id === sharedId).odds.W, "1.95");
  });

  it("persists odds with the rest of the day", () => {
    const storage = memoryStorage();
    const state = loadState(storage);
    const today = toIsoDate();
    let day = getDay(state, today);
    const matchId = day.templates[0].matches[0].id;
    day = updateMatchOdds(day, matchId, "W", "1.85");
    setDay(state, today, day);
    saveState(storage, state);

    const reloaded = getDay(loadState(storage), today);
    assert.equal(reloaded.templates[0].matches.find((match) => match.id === matchId).odds.W, "1.85");
    assert.equal(reloaded.templates[0].matches[0].outcomes.W, true);
  });

  it("loads an older save that has no odds, without losing matches or toggles", () => {
    const today = toIsoDate();
    const storage = memoryStorage();
    storage.setItem(
      "gary-wager-planner:v1",
      JSON.stringify({
        version: 2,
        selectedDate: today,
        days: {
          [today]: {
            isSample: false,
            unusedMatches: [],
            templates: [
              {
                id: "t1",
                name: "Template 1",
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
            ],
            activeTemplateId: "t1",
          },
        },
      }),
    );

    const day = getDay(loadState(storage), today);
    assert.equal(day.templates[0].matches[0].id, "kept-1");
    assert.deepEqual(day.templates[0].matches[0].outcomes, { W: false, D: true, L: true });
    assert.deepEqual(day.templates[0].matches[0].odds, { W: "", D: "", L: "" });
  });
});
