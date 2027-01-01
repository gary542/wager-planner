import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createMatch } from "../js/model.js";
import { routeColour } from "../js/routes.js";
import {
  assignOverlaySegmentSlots,
  assignSkipLaneSlots,
  matchMembershipLabel,
  mergeOverlayMatches,
  overlayHopPoints,
  overlayRouteColour,
  resolveOverlayHighlight,
  segmentCrossesBox,
  skippedOverlayMatchIds,
  templateLineDash,
  templateRouteHops,
} from "../js/overlay.js";

function match(id, kickoff, home, outcomes = { W: true, D: true, L: true }) {
  return createMatch({
    id,
    kickoff,
    home,
    away: "Demo",
    outcomes,
  });
}

describe("overlay match merge", () => {
  it("unions matches from the chosen templates in kick-off order", () => {
    const shared = match("shared", "15:00", "Paper Town");
    const onlyFirst = match("first", "12:30", "Northbridge");
    const onlySecond = match("second", "17:30", "Bench Sample");
    const merged = mergeOverlayMatches([
      { id: "t1", name: "Template 1", matches: [onlyFirst, shared] },
      { id: "t2", name: "Template 2", matches: [shared, onlySecond] },
    ]);

    assert.deepEqual(
      merged.map((item) => item.home),
      ["Northbridge", "Paper Town", "Bench Sample"],
    );
    assert.deepEqual(
      merged.map((item) => item.memberships.map((membership) => membership.templateName)),
      [["Template 1"], ["Template 1", "Template 2"], ["Template 2"]],
    );
    assert.equal(matchMembershipLabel(merged[0], 2), "Template 1 only");
    assert.equal(matchMembershipLabel(merged[1], 2), "In Template 1 and Template 2");
    assert.equal(matchMembershipLabel(merged[2], 2), "Template 2 only");
  });

  it("keeps each template's own on/off choices on a shared match", () => {
    const merged = mergeOverlayMatches([
      {
        id: "t1",
        name: "Template 1",
        matches: [match("shared", "15:00", "Paper Town", { W: true, D: false, L: true })],
      },
      {
        id: "t2",
        name: "Template 2",
        matches: [match("shared", "15:00", "Paper Town", { W: false, D: true, L: true })],
      },
    ]);

    assert.equal(merged[0].memberships[0].outcomes.D, false);
    assert.equal(merged[0].memberships[1].outcomes.W, false);
    assert.equal(merged[0].memberships[1].outcomes.D, true);
  });
});

describe("overlay routes that skip matches", () => {
  it("joins a template's own matches and skips a match that template does not include", () => {
    const templateMatches = [
      match("a", "12:30", "Northbridge"),
      match("c", "17:30", "Layout United"),
    ];
    const hops = templateRouteHops(templateMatches, ["W", "L"]);
    assert.deepEqual(hops, [
      { fromMatchId: "a", from: "W", toMatchId: "c", to: "L" },
    ]);
    assert.equal(hops.some((hop) => hop.fromMatchId === "b" || hop.toMatchId === "b"), false);
  });

  it("fans routes that share the same overlay segment", () => {
    const hops = templateRouteHops(
      [match("a", "12:30", "Northbridge"), match("c", "17:30", "Layout United")],
      ["W", "W"],
    );
    const slots = assignOverlaySegmentSlots([hops, hops, templateRouteHops(
      [match("a", "12:30", "Northbridge"), match("c", "17:30", "Layout United")],
      ["W", "D"],
    )]);
    assert.equal(slots[0][0].count, 2);
    assert.notEqual(slots[0][0].slot, slots[1][0].slot);
    assert.equal(slots[2][0].count, 1);
  });

  it("gives each template its own line style and each route its template-view colour", () => {
    assert.deepEqual(templateLineDash(0), []);
    assert.notDeepEqual(templateLineDash(1), templateLineDash(0));
    assert.notDeepEqual(templateLineDash(2), templateLineDash(1));
    assert.equal(overlayRouteColour(0, 8).css, routeColour(0, 8).css);
    assert.equal(overlayRouteColour(3, 8).css, routeColour(3, 8).css);
    assert.notEqual(overlayRouteColour(0, 8).css, overlayRouteColour(1, 8).css);
    const colours = Array.from({ length: 8 }, (_, index) => overlayRouteColour(index, 8).css);
    assert.equal(new Set(colours).size, 8);
  });

  it("lists the overlay matches a hop skips", () => {
    assert.deepEqual(skippedOverlayMatchIds(["a", "b", "c", "d"], "a", "c"), ["b"]);
    assert.deepEqual(skippedOverlayMatchIds(["a", "b", "c"], "a", "b"), []);
    assert.deepEqual(skippedOverlayMatchIds(["a", "b", "c"], "c", "a"), []);
  });

  it("keeps a straight hop when nothing is skipped, and routes a skip clear of the boxes", () => {
    const straight = overlayHopPoints({ x: 40, y: 80 }, { x: 90, y: 220 }, [], 300);
    assert.deepEqual(straight, [
      { x: 40, y: 80 },
      { x: 90, y: 220 },
    ]);

    const skipped = { left: 20, right: 260, top: 120, bottom: 190 };
    const destination = { left: 20, right: 260, top: 240, bottom: 288 };
    const path = overlayHopPoints(
      { x: 40, y: 80 },
      { x: 90, y: 240 },
      [skipped],
      286,
      { enterY: 104, exitY: 214 },
    );
    assert.deepEqual(path[0], { x: 40, y: 80 });
    assert.deepEqual(path[path.length - 1], { x: 90, y: 240 });
    assert.ok(path.some((point) => point.x === 286));
    assert.equal(path[3].y, 214);
    for (let index = 0; index < path.length - 1; index += 1) {
      assert.equal(segmentCrossesBox(path[index], path[index + 1], skipped), false);
      assert.equal(segmentCrossesBox(path[index], path[index + 1], destination), false);
    }
    assert.equal(segmentCrossesBox({ x: 40, y: 80 }, { x: 90, y: 240 }, skipped), true);
  });

  it("fans skip lanes that pass the same matches", () => {
    const lanes = assignSkipLaneSlots([["bench"], ["bench"], [], ["bench"]], 270, 300);
    assert.equal(lanes[2], null);
    assert.equal(new Set(lanes.filter((value) => value != null)).size, 3);
    assert.ok(lanes[0] > 270 && lanes[0] < 300);
  });

  it("clears an overlay highlight when that template route is gone", () => {
    const templates = [
      {
        id: "t1",
        name: "Template 1",
        matches: [match("a", "12:30", "Northbridge", { W: true, D: false, L: true })],
      },
    ];
    assert.equal(resolveOverlayHighlight(templates, { templateId: "t1", picks: ["D"] }), null);
    const kept = resolveOverlayHighlight(templates, { templateId: "t1", picks: ["W"] });
    assert.equal(kept.templateName, "Template 1");
    assert.deepEqual(kept.picks, ["W"]);
  });
});
