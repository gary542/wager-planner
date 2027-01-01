import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createSampleDay } from "../js/model.js";
import { iteratePermutations, permutationAt } from "../js/permutations.js";
import { getDay, loadState, saveState, setDay } from "../js/storage.js";
import {
  exchangeMatch, migrateDay, removeMatchFromDay, snapshotTemplate,
  toggleTemplateOutcome, updateMatchDetails, updateMatchOdds, updateTemplateStake,
} from "../js/templates.js";
import {
  linkRouteIndex, linkSlot, mergeOverlayMatches, overlayLayers,
  overlayPageForRoute, overlayPlan, overlayRouteCount,
} from "../js/overlay.js";
import { routeView } from "../js/routes.js";

describe("template snapshots", () => {
  it("keeps choices, stake and prices independent through edits, swaps, removals and reload", () => {
    let day = migrateDay(createSampleDay());
    const source = day.templates[0];
    const first = source.matches[0].id;
    day = updateTemplateStake(day, source.id, "5");
    day = updateMatchOdds(day, first, "W", "5/2");
    day = snapshotTemplate(day, source.id);
    const saved = day.snapshots[0];
    assert.notEqual(saved.id, source.id);
    assert.notEqual(saved.matches[0].odds, day.templates[0].matches[0].odds);
    day = updateMatchOdds(day, first, "W", "EVS");
    day = updateTemplateStake(day, source.id, "2");
    day = toggleTemplateOutcome(day, source.id, first, "D");
    day = snapshotTemplate(day, source.id);
    const shared = mergeOverlayMatches(overlayLayers(day))[0];
    assert.deepEqual(shared.memberships.map((item) => item.odds.W), ["3.5", "2", "2"]);
    day = exchangeMatch(day, source.id, source.matches[1].id, day.unusedMatches[0].id);
    day = removeMatchFromDay(day, first);
    let raw;
    const storage = { getItem: () => raw, setItem: (_, text) => { raw = text; } };
    const state = loadState(storage);
    setDay(state, state.selectedDate, day);
    saveState(storage, state);
    const loaded = getDay(loadState(storage), state.selectedDate);
    assert.deepEqual(loaded.snapshots[0], saved);
    assert.deepEqual(loaded.snapshots.map((s) => s.stake), ["5", "2"]);
    assert.deepEqual(loaded.snapshots.map((s) => s.matches[0].outcomes.D), [true, false]);
    assert.equal(loaded.templates.length, 2);
    assert.equal(loaded.templates.some((t) => t.matches.some((m) => m.id === first)), false);
    assert.equal(overlayRouteCount(loaded.snapshots), 243 + 162);
  });

  it("keeps rescheduled matches in separate rows so both routes follow kick-off order", () => {
    let day = migrateDay(createSampleDay());
    const template = day.templates[0];
    day = snapshotTemplate(day, template.id);
    const match = template.matches[0];
    day = updateMatchDetails(day, match.id, { ...match, kickoff: "22:00" });
    const layers = overlayLayers(day);
    const rows = mergeOverlayMatches(layers);
    assert.equal(rows.length, 6);
    assert.equal(rows[0].kickoff, match.kickoff);
    assert.equal(rows.at(-1).kickoff, "22:00");
    assert.deepEqual(rows[0].memberships.map((m) => m.templateId), [day.snapshots[0].id]);
    assert.deepEqual(rows.at(-1).memberships.map((m) => m.templateId), [template.id]);
  });
});

describe("full overlay", () => {
  it("maps every combination to one line at each step and back to the exact route", () => {
    const template = migrateDay(createSampleDay()).templates[0];
    template.matches[1].outcomes.D = false;
    template.matches[3].outcomes = { W: false, D: true, L: false };
    const routes = [...iteratePermutations(template.matches)];
    const plan = overlayPlan(template);
    assert.equal(plan.total, routes.length);
    plan.steps.forEach((links, i) => {
      assert.equal(links.reduce((sum, link) => sum + link.count, 0), plan.total);
      for (const link of links) {
        const indexes = routes.flatMap((picks, index) =>
          picks[i] === link.from && picks[i + 1] === link.to ? [index] : [],
        );
        assert.equal(link.count, indexes.length);
        indexes.forEach((index, slot) => {
          assert.equal(linkSlot(link, index), slot);
          assert.equal(linkRouteIndex(link, slot), index);
        });
      }
    });
  });

  it("covers billions of routes with at most nine links per step, independent of paging", () => {
    const template = { id: "big", matches: Array.from({ length: 20 }, () => ({})) };
    const plan = overlayPlan(template);
    assert.equal(plan.total, 3 ** 20);
    assert.equal(plan.steps.length, 19);
    for (const links of plan.steps) {
      assert.equal(links.length, 9);
      const last = links.at(-1);
      assert.equal(last.count, 3 ** 18);
      assert.equal(linkRouteIndex(last, last.count - 1), plan.total - 1);
    }
    template.matches[10].outcomes = { W: false, D: false, L: false };
    assert.deepEqual(overlayPlan(template).steps, []);
  });

  it("jumps to the right text page when other layers run out at different times", () => {
    const layers = [5, 0, 3, 20].map((size, i) => ({
      id: String(i),
      matches: Array.from({ length: size }, () => ({})),
    }));
    const plans = layers.map(overlayPlan);
    for (const { template, total } of plans.filter((plan) => plan.total)) {
      for (const index of [0, 16, total - 1]) {
        const page = overlayPageForRoute(plans, template.id, index);
        const entry = routeView(layers, page).items.find((item) => item.template === template && item.index === index);
        assert.deepEqual(entry.picks, permutationAt(template.matches, index));
      }
    }
  });
});
