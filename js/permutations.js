/** Outcome labels used everywhere in the app: W home win, D draw, L away win. */
export const OUTCOMES = Object.freeze(["W", "D", "L"]);

export const OUTCOME_LABELS = Object.freeze({
  W: "Home win",
  D: "Draw",
  L: "Away win",
});

export const DEFAULT_PAGE_SIZE = 50;

/**
 * Outcomes still switched on for a match, in W/D/L order.
 * @param {{ outcomes: Record<string, boolean> }} match
 * @returns {string[]}
 */
export function enabledOutcomes(match) {
  const flags = match?.outcomes ?? {};
  return OUTCOMES.filter((outcome) => flags[outcome] !== false);
}

/**
 * Matches that currently have every outcome turned off.
 * A complete permutation needs one outcome from every match, so any such
 * match makes the permutation count zero.
 * @param {Array<{ outcomes: Record<string, boolean> }>} matches
 */
export function matchesWithNoOutcomes(matches) {
  return (matches ?? []).filter((match) => enabledOutcomes(match).length === 0);
}

/**
 * Number of permutations: product of still-on outcomes across all matches.
 * No matches, or any match with all three outcomes off, yields 0.
 * @param {Array<{ outcomes: Record<string, boolean> }>} matches
 * @returns {number}
 */
export function permutationCount(matches) {
  if (!matches || matches.length === 0) return 0;

  let count = 1;
  for (const match of matches) {
    const n = enabledOutcomes(match).length;
    if (n === 0) return 0;
    count *= n;
  }
  return count;
}

/**
 * Cartesian product of still-on outcomes, one outcome per match.
 * Yields arrays of outcome letters aligned with `matches`.
 * @param {Array<{ outcomes: Record<string, boolean> }>} matches
 * @returns {Generator<string[]>}
 */
export function* iteratePermutations(matches) {
  const total = permutationCount(matches);
  if (total === 0) return;

  const choices = matches.map((match) => enabledOutcomes(match));
  const indexes = Array(matches.length).fill(0);

  while (true) {
    yield indexes.map((choiceIndex, matchIndex) => choices[matchIndex][choiceIndex]);

    let cursor = matches.length - 1;
    while (cursor >= 0) {
      indexes[cursor] += 1;
      if (indexes[cursor] < choices[cursor].length) break;
      indexes[cursor] = 0;
      cursor -= 1;
    }
    if (cursor < 0) return;
  }
}

/**
 * One page of permutations. Pages are 1-based.
 * @param {Array<{ outcomes: Record<string, boolean> }>} matches
 * @param {number} page
 * @param {number} [pageSize]
 */
export function getPermutationPage(matches, page, pageSize = DEFAULT_PAGE_SIZE) {
  const total = permutationCount(matches);
  const size = Math.max(1, Number(pageSize) || DEFAULT_PAGE_SIZE);
  const pageCount = total === 0 ? 0 : Math.ceil(total / size);
  const safePage = pageCount === 0 ? 1 : Math.min(Math.max(1, Number(page) || 1), pageCount);
  const start = (safePage - 1) * size;
  const end = start + size;
  const items = [];

  if (total > 0) {
    let index = 0;
    for (const permutation of iteratePermutations(matches)) {
      if (index >= start && index < end) {
        items.push(permutation);
      }
      index += 1;
      if (index >= end) break;
    }
  }

  return {
    total,
    page: safePage,
    pageSize: size,
    pageCount,
    start: total === 0 ? 0 : start + 1,
    end: total === 0 ? 0 : start + items.length,
    items,
  };
}

/**
 * Human-readable explanation of the current count.
 * @param {Array<{ home: string, away: string, outcomes: Record<string, boolean> }>} matches
 */
export function permutationExplanation(matches) {
  if (!matches || matches.length === 0) {
    return "Add matches for this wagering day to generate permutations.";
  }

  const blocked = matchesWithNoOutcomes(matches);
  if (blocked.length > 0) {
    const names = blocked.map((match) => `${match.home} v ${match.away}`).join("; ");
    const noun = blocked.length === 1 ? "match has" : "matches have";
    return `${blocked.length} ${noun} every outcome turned off (${names}). A permutation needs one outcome from each match, so the count is 0 until at least one outcome is switched back on, or the match is removed.`;
  }

  const parts = matches.map((match) => enabledOutcomes(match).length);
  const product = parts.join(" × ");
  const count = permutationCount(matches);
  return `The count is the product of the outcomes still switched on for each match: ${product} = ${count.toLocaleString("en-GB")}. Turned-off outcomes are left out of every permutation.`;
}
