/** Outcome labels used everywhere in the app: W home win, D draw, L away win. */
export const OUTCOMES = Object.freeze(["W", "D", "L"]);

export const OUTCOME_LABELS = Object.freeze({
  W: "Home win",
  D: "Draw",
  L: "Away win",
});

export const DEFAULT_PAGE_SIZE = 50;
export const formatCount = new Intl.NumberFormat("en-GB").format;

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

// Treat the choices like digits with a different base at each match.
// The last match advances fastest, exactly as in iteratePermutations.
function picksAt(choices, index) {
  if (!Number.isInteger(index) || index < 0 || !choices.length) return null;
  const picks = Array(choices.length);
  for (let i = choices.length - 1; i >= 0; i -= 1) {
    const options = choices[i];
    if (!options.length) return null;
    picks[i] = options[index % options.length];
    index = Math.floor(index / options.length);
  }
  return index === 0 ? picks : null;
}

/** The permutation at a 0-based index, or null when out of range. */
export function permutationAt(matches, index) {
  return picksAt((matches ?? []).map(enabledOutcomes), Number(index));
}

/** The 0-based index of a valid permutation, or -1. */
export function permutationIndex(matches, picks) {
  if (!matches?.length || !Array.isArray(picks) || picks.length !== matches.length) return -1;
  let index = 0;
  for (let i = 0; i < matches.length; i += 1) {
    const options = enabledOutcomes(matches[i]);
    const digit = options.indexOf(picks[i]);
    if (digit < 0) return -1;
    index = index * options.length + digit;
  }
  return index;
}

/** Pages and the displayed start/end positions are 1-based. */
export function pageBounds(total, page, pageSize = DEFAULT_PAGE_SIZE) {
  const size = Number.isFinite(Number(pageSize))
    ? Math.max(1, Math.floor(Number(pageSize) || DEFAULT_PAGE_SIZE))
    : DEFAULT_PAGE_SIZE;
  const pageCount = Math.ceil(total / size);
  const safePage = Math.max(1, Math.min(Math.floor(Number(page) || 1), pageCount));
  return {
    total,
    page: safePage,
    pageSize: size,
    pageCount,
    start: total === 0 ? 0 : (safePage - 1) * size + 1,
    end: Math.min(total, safePage * size),
  };
}

export function getPermutationPage(matches, page, pageSize = DEFAULT_PAGE_SIZE) {
  const bounds = pageBounds(permutationCount(matches), page, pageSize);
  const choices = (matches ?? []).map(enabledOutcomes);
  const items = [];
  const offset = Math.max(0, bounds.start - 1);
  for (let i = 0; i < bounds.pageSize && offset + i < bounds.total; i += 1) {
    items.push(picksAt(choices, offset + i));
  }
  return { ...bounds, items };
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
  return `The count is the product of the outcomes still switched on for each match: ${product} = ${formatCount(count)}. Turned-off outcomes are left out of every permutation.`;
}
