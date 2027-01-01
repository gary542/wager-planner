import { enabledOutcomes, permutationCount } from "./permutations.js?v=fr4";

/** A pair is marked when it appears in more than this many permutations. Exactly this many is allowed. */
export const PAIR_REPEAT_LIMIT = 3;

/**
 * How many current permutations contain both a chosen outcome from match A
 * and a chosen outcome from match B. Equal to the product of enabled-outcome
 * counts on every other match. Independent of which W/D/L letters are paired,
 * as long as both letters are still on.
 *
 * @param {Array<{ outcomes: Record<string, boolean> }>} matches
 * @param {number} indexA
 * @param {number} indexB
 * @returns {number}
 */
export function pairPermutationCount(matches, indexA, indexB) {
  if (!matches || matches.length < 2) return 0;
  if (indexA === indexB) return 0;
  if (indexA < 0 || indexB < 0 || indexA >= matches.length || indexB >= matches.length) return 0;
  if (permutationCount(matches) === 0) return 0;

  let count = 1;
  for (let i = 0; i < matches.length; i += 1) {
    if (i === indexA || i === indexB) continue;
    count *= enabledOutcomes(matches[i]).length;
  }
  return count;
}

export function outcomeKey(matchIndex, outcome) {
  return `${matchIndex}:${outcome}`;
}

function pairSort(a, b) {
  if (b.count !== a.count) return b.count - a.count;
  if (a.matchIndexA !== b.matchIndexA) return a.matchIndexA - b.matchIndexA;
  if (a.matchIndexB !== b.matchIndexB) return a.matchIndexB - b.matchIndexB;
  if (a.outcomeA !== b.outcomeA) return a.outcomeA.localeCompare(b.outcomeA);
  return a.outcomeB.localeCompare(b.outcomeB);
}

/**
 * Every still-on outcome pair from two different matches whose shared
 * permutation count is greater than `limit`.
 *
 * @param {Array<{ outcomes: Record<string, boolean> }>} matches
 * @param {number} [limit]
 */
export function findOverLimitPairs(matches, limit = PAIR_REPEAT_LIMIT) {
  const pairs = [];
  const total = permutationCount(matches);
  if (total === 0) return pairs;
  const choices = matches.map(enabledOutcomes);

  for (let i = 0; i < matches.length; i += 1) {
    const outcomesI = choices[i];
    for (let j = i + 1; j < matches.length; j += 1) {
      const outcomesJ = choices[j];
      const count = total / (outcomesI.length * outcomesJ.length);
      if (count <= limit) continue;
      for (const outcomeA of outcomesI) {
        for (const outcomeB of outcomesJ) {
          pairs.push({
            matchIndexA: i,
            matchIndexB: j,
            outcomeA,
            outcomeB,
            count,
          });
        }
      }
    }
  }

  pairs.sort(pairSort);
  return pairs;
}

/**
 * Outcome keys (`matchIndex:W`) that take part in at least one over-limit pair.
 * @param {ReturnType<typeof findOverLimitPairs>} pairs
 * @returns {Set<string>}
 */
export function markedOutcomeKeys(pairs) {
  const keys = new Set();
  for (const pair of pairs) {
    keys.add(outcomeKey(pair.matchIndexA, pair.outcomeA));
    keys.add(outcomeKey(pair.matchIndexB, pair.outcomeB));
  }
  return keys;
}

function undirectedPairKey(indexA, outcomeA, indexB, outcomeB) {
  if (indexA < indexB) return `${indexA}:${outcomeA}|${indexB}:${outcomeB}`;
  return `${indexB}:${outcomeB}|${indexA}:${outcomeA}`;
}

/**
 * Lookup set of over-limit pairs for marking a permutation row.
 * @param {ReturnType<typeof findOverLimitPairs>} pairs
 * @returns {Set<string>}
 */
export function overLimitPairKeys(pairs) {
  return new Set(
    pairs.map((pair) => undirectedPairKey(pair.matchIndexA, pair.outcomeA, pair.matchIndexB, pair.outcomeB)),
  );
}

/**
 * For one permutation, true at each index whose outcome shares an over-limit
 * pair with another outcome in the same row.
 *
 * @param {string[]} permutation
 * @param {Set<string>} pairKeys
 * @returns {boolean[]}
 */
export function permutationRowMarks(permutation, pairKeys) {
  const marks = Array(permutation.length).fill(false);
  for (let i = 0; i < permutation.length; i += 1) {
    for (let j = i + 1; j < permutation.length; j += 1) {
      if (pairKeys.has(undirectedPairKey(i, permutation[i], j, permutation[j]))) {
        marks[i] = true;
        marks[j] = true;
      }
    }
  }
  return marks;
}

/**
 * Live analysis used by the UI. Recalculate after any board change.
 * @param {Array<{ outcomes: Record<string, boolean> }>} matches
 * @param {number} [limit]
 */
export function analysePairLimits(matches, limit = PAIR_REPEAT_LIMIT) {
  const pairs = findOverLimitPairs(matches, limit);
  return {
    limit,
    pairs,
    pairCount: pairs.length,
    markedKeys: markedOutcomeKeys(pairs),
    pairKeys: overLimitPairKeys(pairs),
  };
}
