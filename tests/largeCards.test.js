import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PAGE_SIZE, getPermutationPage, iteratePermutations } from "../js/permutations.js";
import { permutationAt, permutationIndex, routeView } from "../js/routes.js";
import { permutationReturns, templateReturns } from "../js/odds.js";

function card(size, id = "a") {
  const matches = Array.from({ length: size }, () => ({
    outcomes: { W: true, D: true, L: true },
    odds: { W: "2", D: "3", L: "5/2" },
  }));
  return { id, matches };
}

describe("direct route lookup", () => {
  it("matches the generator with different choices at each position", () => {
    const { matches } = card(5);
    matches[1].outcomes.D = false;
    matches[2].outcomes = { W: false, D: true, L: false };
    matches[4].outcomes.W = false;
    const all = [...iteratePermutations(matches)];
    all.forEach((picks, index) => {
      assert.deepEqual(permutationAt(matches, index), picks);
      assert.equal(permutationIndex(matches, picks), index);
    });
    assert.equal(permutationAt(matches, all.length), null);
    assert.equal(permutationAt(matches, -1), null);
    assert.equal(permutationAt(matches, 1.5), null);
    assert.deepEqual(getPermutationPage(matches, 3, 7).items, all.slice(14, 21));
  });

  it("jumps straight to the last page of more than three billion routes", () => {
    const { matches } = card(20);
    const last = 3 ** 20 - 1;
    const picks = Array(20).fill("L");
    assert.deepEqual(permutationAt(matches, last), picks);
    assert.equal(permutationIndex(matches, picks), last);
    const page = getPermutationPage(matches, Math.ceil((last + 1) / DEFAULT_PAGE_SIZE));
    assert.equal(page.end, last + 1);
    assert.deepEqual(page.items, [picks]);
  });
});

describe("bounded route drawings", () => {
  it("shows every route on the sample card and none on blocked cards", () => {
    const template = card(5);
    const view = routeView([template], 2);
    assert.equal(view.paged, false);
    assert.equal(view.drawn.length, 243);
    assert.deepEqual(view.items, view.drawn.slice(50, 100));
    template.matches[0].outcomes = { W: false, D: false, L: false };
    assert.deepEqual(routeView([template], 2).drawn, []);
    assert.deepEqual(routeView([], 1).items, []);
    assert.equal(permutationAt(template.matches, 0), null);
  });

  it("retains global route numbers and one off-page highlight on a large card", () => {
    const template = card(20);
    const index = 3 ** 20 - 1;
    const highlight = { templateId: template.id, index, picks: permutationAt(template.matches, index) };
    const view = routeView([template], 2, highlight);
    assert.equal(view.total, index + 1);
    assert.equal(view.items.length, DEFAULT_PAGE_SIZE);
    assert.equal(view.items[0].index, 50);
    assert.equal(view.drawn.length, DEFAULT_PAGE_SIZE + 1);
    assert.equal(view.drawn.at(-1).index, index);
    const last = routeView([template], view.pageCount, highlight);
    assert.equal(last.drawn.length, 1);
    assert.deepEqual(last.items[0].picks, highlight.picks);
  });

  it("interleaves overlays and skips exhausted templates across page boundaries", () => {
    const templates = [card(3), card(0, "empty"), card(5, "b"), card(2, "c")];
    const all = templates.map(({ matches }) => [...iteratePermutations(matches)]);
    const expected = all[2].flatMap((_, index) =>
      all.flatMap((routes, i) => routes[index] ? [[templates[i].id, index, routes[index]]] : []),
    );
    const actual = [];
    for (let page = 1; page <= Math.ceil(expected.length / DEFAULT_PAGE_SIZE); page += 1) {
      const view = routeView(templates, page);
      assert.equal(view.total, expected.length);
      assert.ok(view.drawn.length <= DEFAULT_PAGE_SIZE);
      actual.push(...view.items.map(({ template, index, picks }) => [template.id, index, picks]));
    }
    assert.deepEqual(actual, expected);
  });

  it("reaches the last overlay page directly, keeping each template's own numbering", () => {
    const templates = [card(20), card(20, "b")];
    const last = routeView(templates, Number.MAX_SAFE_INTEGER);
    assert.equal(last.total, 2 * 3 ** 20);
    assert.deepEqual(last.items.map(({ template, index }) => [template.id, index]), [
      ["a", 3 ** 20 - 1], ["b", 3 ** 20 - 1],
    ]);
  });
});

describe("template returns", () => {
  it("agrees with adding every line, ignoring missing prices on switched-off outcomes", () => {
    const { matches } = card(4);
    matches[0].outcomes.D = false;
    matches[0].odds.D = "";
    matches[1].odds = { W: "10/11", D: "EVS", L: "1.84" };
    matches[2].outcomes = { W: false, D: true, L: false };
    const stake = "£1.25";
    const lines = [...iteratePermutations(matches)].map((picks) => permutationReturns(matches, picks, stake));
    const totals = templateReturns(matches, stake);
    assert.equal(totals.outlay, 1.25 * lines.length);
    for (const field of ["addedReturn", "bookmakerReturn"]) {
      const expected = lines.reduce((sum, line) => sum + line[field], 0);
      assert.ok(Math.abs(totals[field] - expected) < 1e-9);
    }
  });

  it("keeps blank stakes, missing odds, zero stakes and empty cards distinct", () => {
    const { matches } = card(2);
    const incomplete = { addedReturn: null, bookmakerReturn: null };
    assert.deepEqual(templateReturns(matches, ""), { outlay: null, ...incomplete });
    assert.deepEqual(templateReturns([], "1"), { outlay: 0, ...incomplete });
    assert.deepEqual(templateReturns(matches, "0"), { outlay: 0, addedReturn: 0, bookmakerReturn: 0 });
    matches[1].odds.L = "";
    assert.deepEqual(templateReturns(matches, "2"), { outlay: 18, ...incomplete });
    matches[0].outcomes = { W: false, D: false, L: false };
    assert.deepEqual(templateReturns(matches, "2"), { outlay: 0, ...incomplete });
  });

  it("includes all lines even when only one page is drawn", () => {
    const { matches } = card(20);
    assert.deepEqual(templateReturns(matches, "2"), {
      outlay: 2 * 3 ** 20,
      addedReturn: 2 * 20 * 8.5 * 3 ** 19,
      bookmakerReturn: 2 * 8.5 ** 20,
    });
  });
});
