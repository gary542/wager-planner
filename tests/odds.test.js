import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createMatch } from "../js/model.js";
import {
  displayOdds,
  formatAccaMoney,
  formatAddedOddsFraction,
  formatFractionalOdds,
  parseOdds,
  parseStake,
  permutationOddsProduct,
  permutationOddsTotal,
  permutationReturns,
  formatPermutationOdds,
  storedOddsValue,
} from "../js/odds.js";
import { updateTemplateStake } from "../js/templates.js";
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
    assert.equal(parseOdds("11/10"), 2.1);
    assert.equal(parseOdds("100/30"), 1 + 100 / 30);
    assert.equal(parseOdds("evens"), 2);
    assert.equal(parseOdds("EVS"), 2);
    assert.equal(parseOdds("1/1"), 2);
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
    assert.equal(formatPermutationOdds(total), "Total odds: 13/4");
    assert.equal(formatAddedOddsFraction(4.25), "13/4");
    assert.equal(formatAddedOddsFraction(10.7666666667), "9.77/1");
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

describe("fraction display", () => {
  it("shows common prices and decimals as fractions", () => {
    assert.equal(formatFractionalOdds(3.5), "5/2");
    assert.equal(formatFractionalOdds(2), "Evens");
    assert.equal(formatFractionalOdds(2.1), "11/10");
    assert.equal(formatFractionalOdds(1.91), "10/11");
    assert.equal(formatFractionalOdds(1 + 100 / 30), "100/30");
    assert.equal(formatFractionalOdds(1.85), "17/20");
    assert.equal(displayOdds("5/2"), "5/2");
    assert.equal(displayOdds("1.85"), "17/20");
    assert.equal(displayOdds(""), "");
  });

  it("stores a usable price as a decimal and leaves a blank blank", () => {
    assert.equal(storedOddsValue("5/2"), "3.5");
    assert.equal(storedOddsValue("evens"), "2");
    assert.equal(storedOddsValue("1.85"), "1.85");
    assert.equal(storedOddsValue("3.10"), "3.10");
    assert.equal(storedOddsValue(""), "");
    assert.equal(storedOddsValue("   "), "");
  });
});

describe("stake returns", () => {
  const matches = [
    matchWithOdds("A", { W: "5/2", D: "3.20", L: "4.00" }),
    matchWithOdds("B", { W: "2.00", D: "3.00", L: "Evens" }),
  ];

  it("returns stake times the added odds and stake times the bookmaker product", () => {
    const result = permutationReturns(matches, ["W", "L"], "10");
    assert.equal(result.complete, true);
    assert.equal(result.addedOdds, 3.5 + 2);
    assert.equal(result.bookmakerOdds, 3.5 * 2);
    assert.equal(result.addedReturn, 55);
    assert.equal(result.bookmakerReturn, 70);
    assert.deepEqual(formatAccaMoney(matches, ["W", "L"], "10").lines, [
      "Total odds: 9/2",
      "Return (added odds): £55.00",
      "Bookmaker return: £70.00",
    ]);
  });

  it("marks returns incomplete when the stake or any odds are blank", () => {
    assert.equal(parseStake(""), null);
    assert.equal(parseStake("£10"), 10);
    const blankStake = permutationReturns(matches, ["W", "L"], "");
    assert.equal(blankStake.complete, false);
    assert.equal(blankStake.addedReturn, null);
    assert.equal(formatAccaMoney(matches, ["W", "L"], "").lines[1], "Return (added odds): incomplete");

    const blankOdds = [
      matchWithOdds("A", { W: "", D: "3.20", L: "4.00" }),
      matchWithOdds("B", { W: "2.00", D: "3.00", L: "2.40" }),
    ];
    const missing = permutationReturns(blankOdds, ["W", "W"], "10");
    assert.equal(missing.complete, false);
    assert.equal(missing.addedReturn, null);
    assert.notEqual(missing.bookmakerReturn, 20);
    assert.equal(permutationOddsProduct(blankOdds, ["W", "W"]).complete, false);
    assert.equal(formatAccaMoney(blankOdds, ["W", "W"], "10").lines[2], "Bookmaker return: incomplete");
  });

  it("remembers a stake on its own template", () => {
    let day = migrateDay({
      isSample: false,
      matches: [matchWithOdds("Paper Town", { W: "1.90", D: "3.10", L: "4.20" })],
    });
    assert.equal(day.templates[0].stake, "");
    day = updateTemplateStake(day, day.templates[0].id, "10");
    assert.equal(day.templates[0].stake, "10");
    day = toggleTemplateOutcome(day, day.templates[0].id, day.templates[0].matches[0].id, "D");
    assert.equal(day.templates[0].stake, "10");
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
    assert.equal(reloaded.templates[0].stake, "");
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
    assert.equal(day.templates[0].stake, "");
  });

  it("migrates saved fractional odds to decimals and keeps the price", () => {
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
                    id: "kept-odds",
                    kickoff: "15:00",
                    home: "Paper Town",
                    away: "Pen Athletic",
                    league: "Sample League",
                    outcomes: { W: true, D: true, L: true },
                    odds: { W: "5/2", D: "1.85", L: "" },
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
    assert.equal(day.templates[0].matches[0].odds.W, "3.5");
    assert.equal(day.templates[0].matches[0].odds.D, "1.85");
    assert.equal(parseOdds(day.templates[0].matches[0].odds.W), 3.5);
    assert.equal(day.templates[0].stake, "");
  });
});
