import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { iteratePermutations } from "../js/permutations.js";
import {
  PAIR_REPEAT_LIMIT,
  pairPermutationCount,
  findOverLimitPairs,
  markedOutcomeKeys,
  analysePairLimits,
  permutationRowMarks,
  overLimitPairKeys,
} from "../js/pairLimits.js";

function match(outcomes, extra = {}) {
  return {
    home: extra.home ?? "Home",
    away: extra.away ?? "Away",
    outcomes: { W: true, D: true, L: true, ...outcomes },
  };
}

function brutePairCount(matches, indexA, outcomeA, indexB, outcomeB) {
  return [...iteratePermutations(matches)].filter(
    (permutation) => permutation[indexA] === outcomeA && permutation[indexB] === outcomeB,
  ).length;
}

describe("PAIR_REPEAT_LIMIT", () => {
  it("is a single constant set to 3", () => {
    assert.equal(PAIR_REPEAT_LIMIT, 3);
  });
});

describe("pairPermutationCount", () => {
  it("equals the product of enabled outcomes on the other matches", () => {
    const matches = [match(), match({ L: false }), match({ W: false, D: false }), match()];
    assert.equal(pairPermutationCount(matches, 0, 1), 1 * 3);
    assert.equal(pairPermutationCount(matches, 0, 2), 2 * 3);
    assert.equal(pairPermutationCount(matches, 1, 3), 3 * 1);
  });

  it("matches a brute-force count of listed permutations", () => {
    const matches = [match({ L: false }), match(), match({ D: false })];
    const formula = pairPermutationCount(matches, 0, 2);
    assert.equal(formula, brutePairCount(matches, 0, "W", 2, "L"));
    assert.equal(formula, brutePairCount(matches, 0, "D", 2, "W"));
  });

  it("returns 0 when there are no permutations", () => {
    const matches = [match(), match({ W: false, D: false, L: false })];
    assert.equal(pairPermutationCount(matches, 0, 1), 0);
  });
});

describe("findOverLimitPairs", () => {
  it("does not mark a pair that appears exactly 3 times", () => {
    const matches = [match(), match(), match()];
    assert.equal(pairPermutationCount(matches, 0, 1), 3);
    assert.deepEqual(findOverLimitPairs(matches), []);
    assert.equal(analysePairLimits(matches).pairCount, 0);
  });

  it("marks a pair that appears 4 times", () => {
    const matches = [
      match({ D: false, L: false }),
      match({ D: false, L: false }),
      match({ L: false }),
      match({ L: false }),
    ];
    assert.equal(pairPermutationCount(matches, 0, 1), 4);
    const pairs = findOverLimitPairs(matches);
    assert.ok(pairs.length > 0);
    assert.ok(pairs.every((pair) => pair.count > 3));
    assert.ok(pairs.some((pair) => pair.matchIndexA === 0 && pair.matchIndexB === 1 && pair.count === 4));
  });

  it("excludes turned-off outcomes from pairs", () => {
    const matches = [match(), match(), match(), match({ L: false })];
    const pairs = findOverLimitPairs(matches);
    assert.ok(pairs.length > 0);
    assert.equal(
      pairs.some((pair) => pair.outcomeA === "L" && pair.matchIndexA === 3),
      false,
    );
    assert.equal(
      pairs.some((pair) => pair.outcomeB === "L" && pair.matchIndexB === 3),
      false,
    );
    const keys = markedOutcomeKeys(pairs);
    assert.equal(keys.has("3:L"), false);
    assert.equal(keys.has("3:W"), true);
  });

  it("gives no marks when a match has every outcome off", () => {
    const matches = [match(), match(), match({ W: false, D: false, L: false })];
    const analysis = analysePairLimits(matches);
    assert.equal(analysis.pairCount, 0);
    assert.equal(analysis.markedKeys.size, 0);
    assert.deepEqual(analysis.pairs, []);
  });

  it("sorts pairs with the highest shared count first", () => {
    const matches = [
      match({ D: false, L: false }),
      match(),
      match(),
      match({ L: false }),
    ];
    const pairs = findOverLimitPairs(matches);
    for (let i = 1; i < pairs.length; i += 1) {
      assert.ok(pairs[i - 1].count >= pairs[i].count);
    }
  });
});

describe("permutationRowMarks", () => {
  it("marks outcomes in a row that form an over-limit pair", () => {
    const matches = [match(), match(), match(), match()];
    const analysis = analysePairLimits(matches);
    const row = ["W", "D", "L", "W"];
    const marks = permutationRowMarks(row, analysis.pairKeys);
    assert.deepEqual(marks, [true, true, true, true]);
  });

  it("leaves a row unmarked when no pair is over the limit", () => {
    const matches = [match(), match(), match()];
    const analysis = analysePairLimits(matches);
    const marks = permutationRowMarks(["W", "D", "L"], overLimitPairKeys(analysis.pairs));
    assert.deepEqual(marks, [false, false, false]);
  });
});
