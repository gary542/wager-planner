import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createMatch } from "../js/model.js";
import {
  assignSegmentSlots,
  formatRouteCountLabel,
  formatRouteLabel,
  formatRouteText,
  permutationAt,
  permutationIndex,
  resolveHighlight,
  resolveRoute,
  routeColour,
  routeIsValid,
  routeSteps,
  spreadSlots,
} from "../js/routes.js";

function match(home, outcomes) {
  return createMatch({
    kickoff: "15:00",
    home,
    away: "Demo",
    outcomes,
  });
}

describe("route mapping", () => {
  it("maps a permutation onto one outcome per match, top to bottom", () => {
    const matches = [
      match("Paper Town", { W: true, D: true, L: true }),
      match("Pen Athletic", { W: true, D: true, L: true }),
    ];
    const steps = routeSteps(matches, ["D", "L"]);
    assert.deepEqual(
      steps.map((step) => [step.home, step.outcome]),
      [
        ["Paper Town", "D"],
        ["Pen Athletic", "L"],
      ],
    );
    assert.equal(formatRouteText(matches, ["D", "L"]), "Paper Town v Demo D → Pen Athletic v Demo L");
  });

  it("never places a switched-off outcome on a route", () => {
    const matches = [
      match("Paper Town", { W: true, D: false, L: true }),
      match("Pen Athletic", { W: false, D: true, L: true }),
    ];
    assert.equal(routeIsValid(matches, ["D", "D"]), false);
    assert.deepEqual(routeSteps(matches, ["D", "D"]), []);
    assert.equal(permutationIndex(matches, ["W", "W"]), -1);

    const listed = [];
    for (let index = 0; index < 4; index += 1) {
      listed.push(permutationAt(matches, index));
    }
    assert.deepEqual(listed, [
      ["W", "D"],
      ["W", "L"],
      ["L", "D"],
      ["L", "L"],
    ]);
    for (const picks of listed) {
      assert.equal(picks.includes("D") && picks[0] === "D", false);
      assert.equal(picks[1] === "W", false);
    }
  });

  it("finds the index of a permutation in the current order", () => {
    const matches = [
      match("Paper Town", { W: true, D: true, L: false }),
      match("Pen Athletic", { W: true, D: false, L: true }),
    ];
    assert.deepEqual(permutationAt(matches, 0), ["W", "W"]);
    assert.equal(permutationIndex(matches, ["D", "L"]), 3);
    assert.equal(formatRouteLabel(2, 4), "Route 3 of 4");
  });

  it("falls back to the first remaining permutation when the selected route no longer exists", () => {
    const matches = [
      match("Paper Town", { W: true, D: false, L: true }),
      match("Pen Athletic", { W: true, D: true, L: true }),
    ];
    const resolved = resolveRoute(matches, ["D", "W"]);
    assert.equal(resolved.index, 0);
    assert.deepEqual(resolved.picks, ["W", "W"]);
    assert.equal(resolved.total, 6);
  });

  it("keeps the selected permutation when it is still valid", () => {
    const matches = [
      match("Paper Town", { W: true, D: true, L: true }),
      match("Pen Athletic", { W: true, D: true, L: false }),
    ];
    const resolved = resolveRoute(matches, ["L", "D"]);
    assert.deepEqual(resolved.picks, ["L", "D"]);
    assert.equal(resolved.index, permutationIndex(matches, ["L", "D"]));
  });

  it("shows no route when the permutation count is 0", () => {
    const matches = [
      match("Paper Town", { W: false, D: false, L: false }),
      match("Pen Athletic", { W: true, D: true, L: true }),
    ];
    const resolved = resolveRoute(matches, ["W", "W"]);
    assert.equal(resolved.total, 0);
    assert.equal(resolved.index, -1);
    assert.equal(resolved.picks, null);
    assert.deepEqual(resolved.steps, []);
    assert.equal(formatRouteLabel(resolved.index, resolved.total), "No route");
    assert.equal(formatRouteText(matches, resolved.picks), "No route to show.");
  });
});

describe("route colours and segments", () => {
  it("gives each route a stable colour and keeps a small set well separated", () => {
    const first = routeColour(0, 12);
    const again = routeColour(0, 12);
    assert.equal(first.css, again.css);

    const colours = Array.from({ length: 12 }, (_, index) => routeColour(index, 12));
    assert.equal(new Set(colours.map((colour) => colour.css)).size, 12);

    const hues = colours.map((colour) => colour.hue).sort((left, right) => left - right);
    for (let index = 1; index < hues.length; index += 1) {
      assert.ok(hues[index] - hues[index - 1] > 8);
    }
    assert.equal(routeColour(242, 243).css, routeColour(242, 243).css);
    assert.notEqual(routeColour(0, 243).css, routeColour(242, 243).css);
  });

  it("spreads lane slots inside the span and keeps them apart", () => {
    assert.deepEqual(spreadSlots(1, 4, 20), [12]);
    const slots = spreadSlots(4, 0, 40);
    assert.equal(slots.length, 4);
    assert.ok(slots[0] > 0);
    assert.ok(slots[3] < 40);
    for (let index = 1; index < slots.length; index += 1) {
      assert.ok(slots[index] > slots[index - 1]);
    }
    assert.ok(slots[1] - slots[0] > 5);
  });

  it("fans routes that share the same segment and leaves a lone segment centred", () => {
    const routes = [
      ["W", "W", "L"],
      ["W", "W", "D"],
      ["W", "D", "L"],
      ["L", "W", "L"],
    ];
    const segments = assignSegmentSlots(routes);
    assert.equal(segments[0][0].from, "W");
    assert.equal(segments[0][0].to, "W");
    assert.equal(segments[0][0].count, 2);
    assert.equal(segments[1][0].count, 2);
    assert.notEqual(segments[0][0].slot, segments[1][0].slot);
    assert.equal(segments[2][0].count, 1);
    assert.equal(segments[2][0].slot, 0);
    assert.equal(segments[0][1].count, 2);
    assert.equal(segments[3][1].count, 2);
    assert.notEqual(segments[0][1].slot, segments[3][1].slot);
    assert.equal(segments[1][1].count, 1);
    assert.equal(formatRouteCountLabel(243), "243 routes");
    assert.equal(formatRouteCountLabel(0), "No routes");
  });

  it("clears a highlight when that permutation is no longer valid", () => {
    const matches = [
      match("Paper Town", { W: true, D: false, L: true }),
      match("Pen Athletic", { W: true, D: true, L: true }),
    ];
    const cleared = resolveHighlight(matches, ["D", "W"]);
    assert.equal(cleared.index, -1);
    assert.equal(cleared.picks, null);
    assert.equal(cleared.total, 6);

    const kept = resolveHighlight(matches, ["L", "D"]);
    assert.deepEqual(kept.picks, ["L", "D"]);
    assert.equal(kept.index, permutationIndex(matches, ["L", "D"]));
  });
});
