import {
  enabledOutcomes,
  formatCount,
  pageBounds,
  permutationAt,
  permutationCount,
  permutationIndex,
} from "./permutations.js?v=fr4";

export { permutationAt, permutationIndex };

// Keep the five-match sample (243 routes) intact. Larger drawings follow
// the route list, so a saved day can never create millions of canvas paths.
export const MAX_DRAWN_ROUTES = 250;

/**
 * True when picks choose one still-on outcome from every match, in match order.
 * @param {Array<{ outcomes: Record<string, boolean> }>} matches
 * @param {string[] | null | undefined} picks
 */
export function routeIsValid(matches, picks) {
  if (!matches || matches.length === 0 || !Array.isArray(picks) || picks.length !== matches.length) {
    return false;
  }
  return picks.every((outcome, index) => enabledOutcomes(matches[index]).includes(outcome));
}

/**
 * List routes in rounds so an overlay page compares the same route numbers
 * across templates. Skip whole rounds up to each template's last route.
 */
function routeEntries(sources, offset, limit) {
  let active = sources.filter((source) => source.total > 0);
  let index = 0;
  while (active.length && offset >= active.length) {
    const end = active.reduce((min, source) => Math.min(min, source.total), Infinity);
    const rounds = Math.min(end - index, Math.floor(offset / active.length));
    offset -= rounds * active.length;
    index += rounds;
    active = active.filter((source) => source.total > index);
  }

  const entries = [];
  while (active.length && entries.length < limit) {
    for (const { template, total } of active.slice(offset)) {
      entries.push({ template, total, index, picks: permutationAt(template.matches, index) });
      if (entries.length === limit) break;
    }
    offset = 0;
    index += 1;
    active = active.filter((source) => source.total > index);
  }
  return entries;
}

/** One bounded set of routes shared by the list, drawing and hit testing. */
export function routeView(templates, page, highlight) {
  const sources = templates.map((template) => ({ template, total: permutationCount(template.matches) }));
  const total = sources.reduce((sum, source) => sum + source.total, 0);
  const bounds = pageBounds(total, page);
  const offset = Math.max(0, bounds.start - 1);
  const paged = total > MAX_DRAWN_ROUTES;
  const drawn = routeEntries(sources, paged ? offset : 0, paged ? bounds.pageSize : total);
  const items = paged ? [...drawn] : drawn.slice(offset, bounds.end);
  if (paged && highlight?.picks) {
    const source = sources.find(({ template }) => template.id === highlight.templateId);
    if (source && !drawn.some((entry) => entry.template === source.template && entry.index === highlight.index)) {
      drawn.push({ ...source, index: highlight.index, picks: highlight.picks });
    }
  }
  return { ...bounds, paged, items, drawn };
}

/**
 * Map a permutation onto the matches it visits, top to bottom.
 * @param {Array<{ id: string, kickoff: string, home: string, away: string, outcomes: Record<string, boolean> }>} matches
 * @param {string[] | null | undefined} picks
 */
export function routeSteps(matches, picks) {
  if (!routeIsValid(matches, picks)) return [];
  return picks.map((outcome, matchIndex) => {
    const match = matches[matchIndex];
    return {
      matchIndex,
      matchId: match.id,
      kickoff: match.kickoff,
      home: match.home,
      away: match.away,
      outcome,
    };
  });
}

/**
 * Keep the selected permutation when it still exists. Otherwise fall back to
 * the first remaining permutation, or to no route when the count is 0.
 * @param {Array<{ outcomes: Record<string, boolean> }>} matches
 * @param {string[] | null | undefined} storedPicks
 */
export function resolveRoute(matches, storedPicks) {
  const total = permutationCount(matches);
  if (total === 0) {
    return { index: -1, picks: null, total: 0, steps: [] };
  }

  if (routeIsValid(matches, storedPicks)) {
    const index = permutationIndex(matches, storedPicks);
    return { index, picks: [...storedPicks], total, steps: routeSteps(matches, storedPicks) };
  }

  const picks = permutationAt(matches, 0);
  return { index: 0, picks, total, steps: routeSteps(matches, picks) };
}

export function formatRouteLabel(index, total) {
  if (total <= 0 || index < 0) return "No route";
  return `Route ${formatCount(index + 1)} of ${formatCount(total)}`;
}

export function formatRouteCountLabel(total) {
  if (total <= 0) return "No routes";
  if (total === 1) return "1 route";
  return `${formatCount(total)} routes`;
}

/**
 * Keep a highlighted permutation when it still exists. Otherwise clear the
 * highlight so the current view has no route selected.
 * @param {Array<{ outcomes: Record<string, boolean> }>} matches
 * @param {string[] | null | undefined} storedPicks
 */
export function resolveHighlight(matches, storedPicks) {
  const total = permutationCount(matches);
  if (total === 0 || !routeIsValid(matches, storedPicks)) {
    return { index: -1, picks: null, total, steps: [] };
  }
  const index = permutationIndex(matches, storedPicks);
  return { index, picks: [...storedPicks], total, steps: routeSteps(matches, storedPicks) };
}

/**
 * Distinct route colour for any count. Hue steps by the golden angle so
 * neighbouring routes stay separated; lightness shifts a little so a large
 * set does not collapse onto one band.
 * @param {number} index
 * @param {number} total
 */
export function routeColour(index, total) {
  const safeIndex = Number.isInteger(index) && index >= 0 ? index : 0;
  const hue = (safeIndex * 137.508) % 360;
  const band = safeIndex % 4;
  const lightness = [32, 40, 28, 44][band];
  const saturation = band % 2 === 0 ? 76 : 68;
  return {
    hue,
    saturation,
    lightness,
    css: `hsl(${hue.toFixed(1)} ${saturation}% ${lightness}%)`,
    total: Number(total) || 0,
  };
}

/** Compute just the requested slot, even when many routes share a hop. */
export function slotPosition(slot, count, start, end) {
  return Math.min(start, end) + ((slot + 0.5) / count) * Math.abs(end - start);
}

export function spreadSlots(count, start, end) {
  const slots = Math.max(0, Math.floor(Number(count) || 0));
  const from = Number(start);
  const to = Number(end);
  if (!Number.isFinite(slots) || !Number.isFinite(from) || !Number.isFinite(to)) return [];
  return Array.from({ length: slots }, (_, slot) => slotPosition(slot, slots, from, to));
}

/** Number the occurrences of each key in input order, then fill the group sizes. */
export function groupSlots(keys) {
  const counts = new Map();
  const slots = keys.map((key) => {
    const slot = counts.get(key) ?? 0;
    counts.set(key, slot + 1);
    return slot;
  });
  return slots.map((slot, i) => ({ slot, count: counts.get(keys[i]) }));
}

/**
 * Fan slots for every hop. Routes that share the same from-outcome and
 * to-outcome get different slots so their parallel lines stay apart.
 * @param {string[][]} routes
 */
export function assignSegmentSlots(routes) {
  const list = Array.isArray(routes) ? routes : [];
  const hopCount = Math.max(0, (list[0]?.length ?? 0) - 1);
  const groups = Array.from({ length: hopCount }, (_, hop) =>
    groupSlots(list.map((picks) => `${picks[hop]}>${picks[hop + 1]}`)),
  );
  return list.map((picks, i) =>
    groups.map((slots, hop) => ({
      from: picks[hop],
      to: picks[hop + 1],
      ...slots[i],
    })),
  );
}

/**
 * Readable route text, so the path is not only in the arrows.
 * @param {Array<{ home: string, away: string }>} matches
 * @param {string[] | null | undefined} picks
 */
export function formatRouteText(matches, picks) {
  const steps = routeSteps(matches, picks);
  if (steps.length === 0) return "No route to show.";
  return steps.map((step) => `${step.home} v ${step.away} ${step.outcome}`).join(" → ");
}

export function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  if (length === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
