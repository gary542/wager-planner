import { OUTCOMES } from "./permutations.js";

export function defaultOdds() {
  return { W: "", D: "", L: "" };
}

export function normaliseOdds(input) {
  const odds = defaultOdds();
  if (!input || typeof input !== "object") return odds;
  for (const outcome of OUTCOMES) {
    if (input[outcome] == null) continue;
    odds[outcome] = String(input[outcome]).trim();
  }
  return odds;
}

/**
 * Parse decimal odds such as 1.85, or fractional odds such as 5/2.
 * Blank or invalid values return null.
 * @param {unknown} raw
 * @returns {number | null}
 */
export function parseOdds(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return null;

  const fraction = text.match(/^(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)$/);
  if (fraction) {
    const numerator = Number(fraction[1].replace(",", "."));
    const denominator = Number(fraction[2].replace(",", "."));
    if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
      return null;
    }
    const decimal = numerator / denominator + 1;
    return decimal > 0 ? decimal : null;
  }

  const value = Number(text.replace(",", "."));
  if (!Number.isFinite(value) || value <= 0) return null;
  return value;
}

export function formatOdds(value) {
  return value.toLocaleString("en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Add the odds of the outcomes in one permutation.
 * A blank or invalid price makes the total incomplete; it is never treated as zero.
 *
 * @param {Array<{ odds?: Record<string, string> }>} matches
 * @param {string[]} picks
 */
export function permutationOddsTotal(matches, picks) {
  let sum = 0;
  const missing = [];

  picks.forEach((outcome, index) => {
    const parsed = parseOdds(matches[index]?.odds?.[outcome]);
    if (parsed == null) {
      missing.push({ matchIndex: index, outcome });
      return;
    }
    sum += parsed;
  });

  return {
    complete: missing.length === 0 && picks.length > 0,
    sum: missing.length === 0 && picks.length > 0 ? sum : null,
    missing,
  };
}

export function formatPermutationOdds(total) {
  if (!total.complete) return "Total odds: incomplete";
  return `Total odds: ${formatOdds(total.sum)}`;
}
