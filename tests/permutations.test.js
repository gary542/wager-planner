import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  OUTCOMES,
  enabledOutcomes,
  permutationCount,
  iteratePermutations,
  getPermutationPage,
  matchesWithNoOutcomes,
  permutationExplanation,
} from "../js/permutations.js";

function match(outcomes, extra = {}) {
  return {
    home: extra.home ?? "Home",
    away: extra.away ?? "Away",
    outcomes: { W: true, D: true, L: true, ...outcomes },
  };
}

describe("outcome labels", () => {
  it("uses W/D/L only", () => {
    assert.deepEqual([...OUTCOMES], ["W", "D", "L"]);
  });
});

describe("enabledOutcomes", () => {
  it("returns still-on outcomes in W/D/L order", () => {
    assert.deepEqual(enabledOutcomes(match({ D: false })), ["W", "L"]);
  });

  it("treats missing flags as on", () => {
    assert.deepEqual(enabledOutcomes({ outcomes: {} }), ["W", "D", "L"]);
  });
});

describe("permutationCount", () => {
  it("returns 0 when there are no matches", () => {
    assert.equal(permutationCount([]), 0);
  });

  it("is 3^n when every outcome is on", () => {
    const matches = [match(), match(), match()];
    assert.equal(permutationCount(matches), 27);
  });

  it("is the product of still-on outcomes", () => {
    const matches = [
      match({ L: false }),
      match({ W: false, D: false }),
      match(),
    ];
    assert.equal(permutationCount(matches), 2 * 1 * 3);
  });

  it("returns 0 when any match has all three outcomes off", () => {
    const matches = [match(), match({ W: false, D: false, L: false })];
    assert.equal(permutationCount(matches), 0);
    assert.equal(matchesWithNoOutcomes(matches).length, 1);
  });
});

describe("iteratePermutations", () => {
  it("yields one outcome per match", () => {
    const matches = [match({ D: false, L: false }), match({ W: false })];
    const list = [...iteratePermutations(matches)];
    assert.deepEqual(list, [
      ["W", "D"],
      ["W", "L"],
    ]);
  });

  it("yields nothing when the count is 0", () => {
    const matches = [match({ W: false, D: false, L: false })];
    assert.deepEqual([...iteratePermutations(matches)], []);
  });

  it("lists 3^n combinations when every outcome is on", () => {
    const matches = [match(), match()];
    const list = [...iteratePermutations(matches)];
    assert.equal(list.length, 9);
    assert.deepEqual(list[0], ["W", "W"]);
    assert.deepEqual(list[8], ["L", "L"]);
  });
});

describe("getPermutationPage", () => {
  it("paginates a large list without dropping the total", () => {
    const matches = Array.from({ length: 10 }, () => match());
    const page1 = getPermutationPage(matches, 1, 50);
    assert.equal(page1.total, 59049);
    assert.equal(page1.pageCount, 1181);
    assert.equal(page1.items.length, 50);
    assert.equal(page1.start, 1);
    assert.equal(page1.end, 50);
    assert.deepEqual(page1.items[0], Array(10).fill("W"));

    const last = getPermutationPage(matches, 1181, 50);
    assert.equal(last.items.length, 49);
    assert.equal(last.start, 59001);
    assert.equal(last.end, 59049);
    assert.deepEqual(last.items.at(-1), Array(10).fill("L"));
  });

  it("clamps an out-of-range page", () => {
    const matches = [match({ D: false, L: false })];
    const page = getPermutationPage(matches, 99, 50);
    assert.equal(page.page, 1);
    assert.equal(page.items.length, 1);
  });
});

describe("permutationExplanation", () => {
  it("explains an empty day", () => {
    assert.match(permutationExplanation([]), /Add matches/);
  });

  it("explains a match with every outcome off", () => {
    const text = permutationExplanation([
      match({ W: false, D: false, L: false }, { home: "Paper Town", away: "Pen Athletic" }),
    ]);
    assert.match(text, /every outcome turned off/);
    assert.match(text, /Paper Town v Pen Athletic/);
    assert.match(text, /count is 0/);
  });

  it("shows the product of remaining outcomes", () => {
    const text = permutationExplanation([match({ L: false }), match()]);
    assert.match(text, /2 × 3 = 6/);
  });
});
