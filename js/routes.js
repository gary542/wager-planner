import { enabledOutcomes, iteratePermutations, permutationCount } from "./permutations.js?v=fr1";

function samePicks(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  return left.every((outcome, index) => outcome === right[index]);
}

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
 * The permutation at a 0-based index, or null when that index is out of range.
 * @param {Array<{ outcomes: Record<string, boolean> }>} matches
 * @param {number} index
 * @returns {string[] | null}
 */
export function permutationAt(matches, index) {
  const total = permutationCount(matches);
  const safeIndex = Number(index);
  if (!Number.isInteger(safeIndex) || safeIndex < 0 || safeIndex >= total) return null;

  let cursor = 0;
  for (const picks of iteratePermutations(matches)) {
    if (cursor === safeIndex) return picks;
    cursor += 1;
  }
  return null;
}

/**
 * 0-based index of a permutation, or -1 when it is not in the current list.
 * @param {Array<{ outcomes: Record<string, boolean> }>} matches
 * @param {string[] | null | undefined} picks
 */
export function permutationIndex(matches, picks) {
  if (!routeIsValid(matches, picks)) return -1;
  let cursor = 0;
  for (const current of iteratePermutations(matches)) {
    if (samePicks(current, picks)) return cursor;
    cursor += 1;
  }
  return -1;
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
  return `Route ${(index + 1).toLocaleString("en-GB")} of ${total.toLocaleString("en-GB")}`;
}

export function formatRouteCountLabel(total) {
  if (total <= 0) return "No routes";
  if (total === 1) return "1 route";
  return `${total.toLocaleString("en-GB")} routes`;
}

/**
 * Keep a highlighted permutation when it still exists. Otherwise clear the
 * highlight so the default view can show every route with none selected.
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

/**
 * Evenly spaced positions inside a span. A single slot sits in the middle.
 * @param {number} count
 * @param {number} start
 * @param {number} end
 */
export function spreadSlots(count, start, end) {
  const slots = Math.max(0, Math.floor(Number(count) || 0));
  const from = Number(start);
  const to = Number(end);
  if (slots === 0 || !Number.isFinite(from) || !Number.isFinite(to)) return [];
  if (slots === 1 || to === from) return Array.from({ length: slots }, () => (from + to) / 2);
  const low = Math.min(from, to);
  const high = Math.max(from, to);
  return Array.from({ length: slots }, (_, slot) => low + ((slot + 0.5) / slots) * (high - low));
}

/**
 * Fan slots for every hop. Routes that share the same from-outcome and
 * to-outcome get different slots so their parallel lines stay apart.
 * @param {string[][]} routes
 */
export function assignSegmentSlots(routes) {
  const list = Array.isArray(routes) ? routes : [];
  const hopCount = Math.max(0, (list[0]?.length ?? 0) - 1);
  const groups = Array.from({ length: hopCount }, () => new Map());

  list.forEach((picks, routeIndex) => {
    for (let hop = 0; hop < hopCount; hop += 1) {
      const key = `${picks[hop]}>${picks[hop + 1]}`;
      if (!groups[hop].has(key)) groups[hop].set(key, []);
      groups[hop].get(key).push(routeIndex);
    }
  });

  return list.map((picks, routeIndex) => {
    const segments = [];
    for (let hop = 0; hop < hopCount; hop += 1) {
      const from = picks[hop];
      const to = picks[hop + 1];
      const members = groups[hop].get(`${from}>${to}`) ?? [routeIndex];
      segments.push({
        from,
        to,
        slot: members.indexOf(routeIndex),
        count: members.length,
      });
    }
    return segments;
  });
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
