import { sortMatches } from "./model.js?v=fr4";
import { DEFAULT_PAGE_SIZE, enabledOutcomes, permutationCount } from "./permutations.js?v=fr4";
import { groupSlots, permutationIndex, routeColour, routeIsValid, slotPosition } from "./routes.js?v=fr4";

/**
 * Union of the matches in the chosen templates, in kick-off order.
 * Each match records which of those templates include it and that template's on/off choices.
 * @param {Array<{ id: string, name: string, matches: object[] }>} templates
 */
export function mergeOverlayMatches(templates) {
  const merged = new Map();

  for (const template of templates ?? []) {
    for (const match of template.matches ?? []) {
      const current = merged.get(match.id) ?? {
        id: match.id,
        kickoff: match.kickoff,
        home: match.home,
        away: match.away,
        league: match.league,
        odds: match.odds,
        memberships: [],
      };
      current.memberships.push({
        templateId: template.id,
        templateName: template.name,
        badge: template.badge,
        colour: template.colour,
        odds: match.odds,
        outcomes: { ...(match.outcomes ?? {}) },
      });
      merged.set(match.id, current);
    }
  }

  return sortMatches([...merged.values()]);
}

export function matchMembershipLabel(match, chosenCount) {
  const names = (match?.memberships ?? []).map((item) => item.badge || item.templateName);
  if (names.length === 0) return "Not in the chosen templates";
  if (chosenCount > 1 && names.length === 1) return `${names[0]} only`;
  if (names.length > 2) return `In ${names.join(", ")}`;
  return `In ${names.join(" and ")}`;
}

/**
 * Straight hops for one template route. Consecutive matches in that template
 * are joined even when the overlay stack has other matches between them.
 * @param {Array<{ id: string }>} matches
 * @param {string[] | null | undefined} picks
 */
export function templateRouteHops(matches, picks) {
  if (!Array.isArray(matches) || !Array.isArray(picks) || picks.length !== matches.length || picks.length < 2) {
    return [];
  }

  const hops = [];
  for (let index = 0; index < picks.length - 1; index += 1) {
    hops.push({
      fromMatchId: matches[index].id,
      from: picks[index],
      toMatchId: matches[index + 1].id,
      to: picks[index + 1],
    });
  }
  return hops;
}

/**
 * Fan slots for hops that share the same boxes inside one template.
 * @param {Array<Array<{ fromMatchId: string, from: string, toMatchId: string, to: string }>>} hopLists
 */
export function assignOverlaySegmentSlots(hopLists) {
  const lists = Array.isArray(hopLists) ? hopLists : [];
  const keys = lists.flatMap((hops) =>
    hops.map((hop, i) => `${i}:${hop.fromMatchId}:${hop.from}>${hop.toMatchId}:${hop.to}`),
  );
  const slots = groupSlots(keys);
  let cursor = 0;
  return lists.map((hops) => hops.map((hop) => ({ ...hop, ...slots[cursor++] })));
}

const TEMPLATE_DASHES = [[], [9, 6], [2, 5], [11, 4, 2, 4], [1, 4], [13, 4, 3, 4]];

export function templateLineDash(templateIndex) {
  const index = Number.isInteger(templateIndex) && templateIndex >= 0 ? templateIndex : 0;
  return [...TEMPLATE_DASHES[index % TEMPLATE_DASHES.length]];
}

export function templateLineStyleName(templateIndex) {
  const names = ["solid", "dashed", "dotted", "dash-dot", "fine dotted", "long dash-dot"];
  const index = Number.isInteger(templateIndex) && templateIndex >= 0 ? templateIndex : 0;
  return names[index % names.length];
}

/**
 * Same colour that route has in its own template view.
 * Template identity is the line style, not the colour.
 * @param {number} routeIndex
 * @param {number} routeCount
 */
export function overlayRouteColour(routeIndex, routeCount) {
  return routeColour(routeIndex, routeCount);
}

/**
 * Overlay matches that sit between a hop's two matches.
 * Those are the matches this template does not include.
 * @param {string[]} overlayMatchIds
 * @param {string} fromMatchId
 * @param {string} toMatchId
 */
export function skippedOverlayMatchIds(overlayMatchIds, fromMatchId, toMatchId) {
  const ids = Array.isArray(overlayMatchIds) ? overlayMatchIds : [];
  const from = ids.indexOf(fromMatchId);
  const to = ids.indexOf(toMatchId);
  if (from < 0 || to < 0 || to <= from + 1) return [];
  return ids.slice(from + 1, to);
}

function boxUnion(boxes) {
  const list = Array.isArray(boxes) ? boxes.filter(Boolean) : [];
  if (list.length === 0) return null;
  return {
    left: Math.min(...list.map((box) => box.left)),
    right: Math.max(...list.map((box) => box.right)),
    top: Math.min(...list.map((box) => box.top)),
    bottom: Math.max(...list.map((box) => box.bottom)),
  };
}

/**
 * Box-to-box points for one overlay hop.
 * A hop with no skipped match stays a straight line.
 * A hop that skips matches detours into `laneX`, clear of those matches' W/D/L boxes.
 * @param {{ x: number, y: number }} from
 * @param {{ x: number, y: number }} to
 * @param {Array<{ left: number, right: number, top: number, bottom: number }>} skippedRows
 * @param {number} laneX
 * @param {{ enterY?: number, exitY?: number }} [corridor]
 */
export function overlayHopPoints(from, to, skippedRows, laneX, corridor = {}) {
  const start = { x: Number(from?.x), y: Number(from?.y) };
  const end = { x: Number(to?.x), y: Number(to?.y) };
  const skipped = boxUnion(skippedRows);
  if (!skipped || !Number.isFinite(laneX)) return [start, end];

  const gapAbove = skipped.top - start.y;
  const gapBelow = end.y - skipped.bottom;
  const fallbackEnter = start.y + Math.max(4, Math.min(12, gapAbove / 2));
  const fallbackExit = end.y - Math.max(4, Math.min(12, gapBelow / 2));
  const enterY = Number.isFinite(corridor.enterY) ? corridor.enterY : fallbackEnter;
  const exitY = Number.isFinite(corridor.exitY) ? corridor.exitY : fallbackExit;
  const clearEnter = enterY > start.y && enterY < skipped.top - 2 ? enterY : (start.y + skipped.top) / 2;
  const clearExit = exitY < end.y && exitY > skipped.bottom + 2 ? exitY : (skipped.bottom + end.y) / 2;

  return [
    start,
    { x: start.x, y: clearEnter },
    { x: laneX, y: clearEnter },
    { x: laneX, y: clearExit },
    { x: end.x, y: clearExit },
    end,
  ];
}

/**
 * Lane positions for hops that skip the same overlay matches.
 * @param {Array<string[]>} skippedLists
 * @param {number} laneLeft
 * @param {number} laneRight
 */
export function assignSkipLaneSlots(skippedLists, laneLeft, laneRight) {
  const lists = Array.isArray(skippedLists) ? skippedLists : [];
  const slots = groupSlots(lists.map((ids) => ids?.join("|")));
  return slots.map(({ slot, count }, i) =>
    lists[i]?.length ? slotPosition(slot, count, laneLeft, laneRight) : null,
  );
}

/**
 * True when a segment enters the inside of a box.
 * Touching the edge does not count.
 */
export function segmentCrossesBox(from, to, box, inset = 1) {
  if (!from || !to || !box) return false;
  const left = box.left + inset;
  const right = box.right - inset;
  const top = box.top + inset;
  const bottom = box.bottom - inset;
  if (right <= left || bottom <= top) return false;

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  let t0 = 0;
  let t1 = 1;
  const clip = (p, q) => {
    if (p === 0) return q >= 0;
    const r = q / p;
    if (p < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };

  return (
    clip(-dx, from.x - left) &&
    clip(dx, right - from.x) &&
    clip(-dy, from.y - top) &&
    clip(dy, bottom - from.y) &&
    t0 < t1
  );
}

/**
 * Keep an overlay highlight only while that template route still exists.
 * @param {Array<{ id: string, name: string, matches: object[] }>} templates
 * @param {{ templateId: string, picks: string[] } | null | undefined} highlight
 */
export function resolveOverlayHighlight(templates, highlight) {
  if (!highlight?.templateId || !Array.isArray(highlight.picks)) return null;
  const template = (templates ?? []).find((item) => item.id === highlight.templateId);
  if (!template || !routeIsValid(template.matches, highlight.picks)) return null;
  return {
    templateId: template.id,
    templateName: template.name,
    picks: [...highlight.picks],
    index: permutationIndex(template.matches, highlight.picks),
    total: permutationCount(template.matches),
  };
}

export function overlayRouteCount(templates) {
  return (templates ?? []).reduce((sum, template) => sum + permutationCount(template.matches), 0);
}

/**
 * Draw frozen cards first, with live templates on top. A renamed or rescheduled
 * fixture needs its own row so the original route still follows kick-off order.
 * Price changes alone share a row, with prices shown per layer.
 */
export function overlayLayers(day) {
  return [...(day.snapshots ?? []), ...day.templates].map((layer, styleIndex) => ({
    ...layer,
    styleIndex,
    badge: layer.number ? `S${layer.number}` : layer.name.replace("Template ", "T"),
    matches: layer.matches.map((match) => ({
      ...match,
      id: JSON.stringify([match.id, match.kickoff, match.home, match.away, match.league]),
    })),
  }));
}

/**
 * Every route crosses exactly one link at each step. Fixing two neighbouring
 * picks leaves all other choices free. The remaining digits determine the
 * line's position within that link, in the same order as iteratePermutations.
 */
export function overlayPlan(template) {
  const total = permutationCount(template.matches);
  const steps = [];
  if (total > 0) {
    const choices = template.matches.map(enabledOutcomes);
    let stride = 1;
    for (let i = choices.length - 2; i >= 0; i -= 1) {
      const links = [];
      const radix = choices[i].length * choices[i + 1].length;
      for (const from of choices[i]) {
        for (const to of choices[i + 1]) {
          links.push({
            fromMatchId: template.matches[i].id,
            toMatchId: template.matches[i + 1].id,
            from, to, stride, radix, digit: links.length, count: total / radix,
          });
        }
      }
      steps.push(links);
      stride *= choices[i + 1].length;
    }
    steps.reverse();
  }
  return { template, total, steps };
}

export function linkSlot(link, index) {
  return Math.floor(index / (link.radix * link.stride)) * link.stride + index % link.stride;
}

export function linkRouteIndex(link, slot) {
  return (Math.floor(slot / link.stride) * link.radix + link.digit) * link.stride + slot % link.stride;
}

/** The list alternates layers at each route number, skipping exhausted ones. */
export function overlayPageForRoute(plans, id, index) {
  let offset = 0;
  let before = true;
  for (const plan of plans) {
    offset += Math.min(plan.total, index);
    if (plan.template.id === id) before = false;
    if (before && plan.total > index) offset += 1;
  }
  return Math.floor(offset / DEFAULT_PAGE_SIZE) + 1;
}
