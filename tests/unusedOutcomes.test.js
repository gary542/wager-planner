import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createMatch } from "../js/model.js";
import { unusedOutcomesForTemplate } from "../js/unusedOutcomes.js";
import { exchangeMatch, migrateDay, toggleTemplateOutcome } from "../js/templates.js";

function match(home, outcomes, odds = {}) {
  return createMatch({
    kickoff: home.startsWith("Early") ? "12:30" : "15:00",
    home,
    away: "Demo",
    outcomes,
    odds,
  });
}

describe("unusedOutcomesForTemplate", () => {
  it("lists an outcome that is off when another outcome of the same match is on", () => {
    const result = unusedOutcomesForTemplate([
      match("Paper Town", { W: true, D: false, L: true }, { D: "3.40" }),
    ]);
    assert.equal(result.count, 1);
    assert.equal(result.groups[0].home, "Paper Town");
    assert.deepEqual(result.groups[0].outcomes, [{ outcome: "D", odds: "3.40" }]);
  });

  it("lists nothing when every outcome of a match is on", () => {
    const result = unusedOutcomesForTemplate([
      match("Paper Town", { W: true, D: true, L: true }),
    ]);
    assert.equal(result.count, 0);
    assert.deepEqual(result.groups, []);
  });

  it("lists nothing when every outcome of a match is off", () => {
    const result = unusedOutcomesForTemplate([
      match("Paper Town", { W: false, D: false, L: false }),
    ]);
    assert.equal(result.count, 0);
    assert.deepEqual(result.groups, []);
  });

  it("lists both off outcomes when only one outcome of the 3-way is on", () => {
    const result = unusedOutcomesForTemplate([
      match("Paper Town", { W: false, D: true, L: false }),
    ]);
    assert.deepEqual(
      result.groups[0].outcomes.map((item) => item.outcome),
      ["W", "L"],
    );
    assert.equal(result.count, 2);
  });

  it("keeps matches in the order given, which is kick-off order on a template", () => {
    const result = unusedOutcomesForTemplate([
      match("Early Town", { W: true, D: false, L: true }),
      match("Later Town", { W: false, D: true, L: true }),
    ]);
    assert.deepEqual(
      result.groups.map((group) => group.home),
      ["Early Town", "Later Town"],
    );
  });

  it("gives two templates with different toggles different lists", () => {
    let day = migrateDay({
      isSample: false,
      matches: [
        match("Paper Town", { W: true, D: true, L: true }),
        match("Pen Athletic", { W: true, D: true, L: true }),
      ],
      unusedMatches: [match("Bench Sample", { W: true, D: true, L: true })],
    });

    const template1 = day.templates[0];
    const paper = template1.matches.find((item) => item.home === "Paper Town");
    day = toggleTemplateOutcome(day, template1.id, paper.id, "D");

    day = exchangeMatch(
      day,
      day.templates[0].id,
      day.templates[0].matches.find((item) => item.home === "Pen Athletic").id,
      day.unusedMatches[0].id,
    );

    const template2 = day.templates[1];
    const bench = template2.matches.find((item) => item.home === "Bench Sample");
    day = toggleTemplateOutcome(day, template2.id, bench.id, "W");
    day = toggleTemplateOutcome(day, template2.id, bench.id, "L");

    const list1 = unusedOutcomesForTemplate(day.templates[0].matches);
    const list2 = unusedOutcomesForTemplate(day.templates[1].matches);

    assert.deepEqual(
      list1.groups.map((group) => [group.home, group.outcomes.map((item) => item.outcome)]),
      [["Paper Town", ["D"]]],
    );
    assert.deepEqual(
      list2.groups.map((group) => [group.home, group.outcomes.map((item) => item.outcome)]),
      [
        ["Bench Sample", ["W", "L"]],
        ["Paper Town", ["D"]],
      ],
    );
    assert.equal(list1.count, 1);
    assert.equal(list2.count, 3);
  });

  it("does not list outcomes from matches that are not in the template", () => {
    let day = migrateDay({
      isSample: false,
      matches: [match("Paper Town", { W: true, D: false, L: true })],
      unusedMatches: [match("Bench Sample", { W: false, D: true, L: true })],
    });
    const result = unusedOutcomesForTemplate(day.templates[0].matches);
    assert.equal(result.groups.some((group) => group.home === "Bench Sample"), false);
    assert.equal(result.count, 1);
  });
});
