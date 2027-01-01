import { OUTCOMES, enabledOutcomes, permutationCount } from "./permutations.js?v=fr2";

export function defaultOdds() {
  return { W: "", D: "", L: "" };
}

export function normaliseOdds(input) {
  const odds = defaultOdds();
  if (!input || typeof input !== "object") return odds;
  for (const outcome of OUTCOMES) {
    if (input[outcome] == null) continue;
    odds[outcome] = storedOddsValue(input[outcome]);
  }
  return odds;
}

/**
 * Common UK bookmaker prices, as profit fractions.
 * Used only when a decimal is within 0.005 of that price.
 */
const COMMON_FRACTIONS = [
  [1, 10], [1, 9], [1, 8], [1, 7], [1, 6], [2, 11], [1, 5], [2, 9], [1, 4],
  [3, 10], [2, 7], [1, 3], [4, 11], [2, 5], [4, 9], [1, 2], [8, 15], [4, 7],
  [8, 13], [4, 6], [8, 11], [4, 5], [5, 6], [10, 11], [11, 10], [6, 5], [5, 4],
  [11, 8], [6, 4], [13, 8], [7, 4], [15, 8], [2, 1], [9, 4], [5, 2], [11, 4],
  [3, 1], [10, 3], [100, 30], [7, 2], [4, 1], [9, 2], [5, 1], [11, 2], [6, 1],
  [13, 2], [7, 1], [15, 2], [8, 1], [17, 2], [9, 1], [10, 1], [11, 1], [12, 1],
  [14, 1], [16, 1], [18, 1], [20, 1], [25, 1], [33, 1], [40, 1], [50, 1],
  [66, 1], [80, 1], [100, 1],
];

const COMMON_SNAP = 0.005;

function gcd(left, right) {
  let a = Math.abs(left);
  let b = Math.abs(right);
  while (b) {
    const next = a % b;
    a = b;
    b = next;
  }
  return a || 1;
}

/**
 * Parse decimal odds such as 1.85, fractional odds such as 5/2 or 100/30,
 * or evens / EVS / 1/1. Blank or invalid values return null.
 * @param {unknown} raw
 * @returns {number | null}
 */
export function parseOdds(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  if (/^(evens|evs|even)$/i.test(text)) return 2;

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

/**
 * Store a usable price as a decimal string. Blank stays blank.
 * Invalid text is kept so a half-typed price is not wiped.
 * @param {unknown} raw
 */
export function storedOddsValue(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return "";
  const parsed = parseOdds(text);
  if (parsed == null) return text;
  if (text.includes("/") || /^(evens|evs|even)$/i.test(text)) return String(parsed);
  return text;
}

function reducedProfitFraction(decimal) {
  const profit = decimal - 1;
  if (!(profit > 0)) return null;

  for (const places of [2, 3, 4, 5, 6]) {
    const scale = 10 ** places;
    const scaled = Math.round(profit * scale);
    if (scaled <= 0) continue;
    if (Math.abs(scaled / scale - profit) > 1e-8) continue;
    const divisor = gcd(scaled, scale);
    return { numerator: scaled / divisor, denominator: scale / divisor };
  }

  const scale = 10000;
  const scaled = Math.max(1, Math.round(profit * scale));
  const divisor = gcd(scaled, scale);
  return { numerator: scaled / divisor, denominator: scale / divisor };
}

function closestCommonFraction(decimal) {
  let best = null;
  let bestGap = COMMON_SNAP;
  for (const [numerator, denominator] of COMMON_FRACTIONS) {
    const price = numerator / denominator + 1;
    const gap = Math.abs(price - decimal);
    if (gap <= bestGap) {
      bestGap = gap;
      best = { numerator, denominator, price };
    }
  }
  return best;
}

/**
 * Show decimal odds as a fraction.
 * Evens when the price is 2. A common bookmaker fraction when the decimal is
 * within 0.005 of that price, so 1.91 shows as 10/11. Otherwise the profit
 * (decimal − 1) as a reduced fraction, so 3.5 is 5/2 and 1.85 is 17/20.
 * @param {number} decimal
 * @param {{ snapCommon?: boolean }} [options]
 */
export function formatFractionalOdds(decimal, options = {}) {
  if (!Number.isFinite(decimal) || decimal <= 1) return "";
  if (Math.abs(decimal - 2) < 1e-9) return "Evens";

  if (options.snapCommon !== false) {
    const common = closestCommonFraction(decimal);
    if (common) {
      if (common.numerator === 1 && common.denominator === 1) return "Evens";
      return `${common.numerator}/${common.denominator}`;
    }
  }

  const reduced = reducedProfitFraction(decimal);
  if (!reduced) return "";
  if (reduced.numerator === reduced.denominator) return "Evens";
  return `${reduced.numerator}/${reduced.denominator}`;
}

/** Fraction to show in an odds box. Unparsed text is left as typed. */
export function displayOdds(raw) {
  const text = String(raw ?? "").trim();
  if (!text) return "";
  const parsed = parseOdds(text);
  if (parsed == null) return text;
  return formatFractionalOdds(parsed);
}

const twoDecimals = new Intl.NumberFormat("en-GB", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatOdds(value) {
  return twoDecimals.format(value);
}

/** Parse each pick once for both returns, recording any missing prices. */
function lineOdds(matches, picks) {
  let sum = 0;
  let product = 1;
  const missing = [];
  picks.forEach((outcome, index) => {
    const parsed = parseOdds(matches[index]?.odds?.[outcome]);
    if (parsed == null) {
      missing.push({ matchIndex: index, outcome });
      return;
    }
    sum += parsed;
    product *= parsed;
  });
  const complete = missing.length === 0 && picks.length > 0;
  return { complete, sum: complete ? sum : null, product: complete ? product : null, missing };
}

export function permutationOddsTotal(matches, picks) {
  const { complete, sum, missing } = lineOdds(matches, picks);
  return { complete, sum, missing };
}

export function permutationOddsProduct(matches, picks) {
  const { complete, product, missing } = lineOdds(matches, picks);
  return { complete, product, missing };
}

/**
 * The added total is the sum of the decimal odds, shown as a fractional price.
 * If (sum − 1) reduces to a denominator of 100 or less, that reduced fraction
 * is shown, so 4.25 is 13/4. Otherwise the profit is shown to 2 decimal places
 * over 1, so a sum of 10.766… is 9.77/1. The sum is not snapped to a nearby
 * bookmaker price. A sum of 2 is Evens.
 */
export function formatAddedOddsFraction(sum) {
  if (!Number.isFinite(sum) || sum <= 1) return "";
  if (Math.abs(sum - 2) < 1e-9) return "Evens";
  const profit = sum - 1;
  const scale = 10000;
  const scaled = Math.round(profit * scale);
  if (scaled > 0) {
    const divisor = gcd(scaled, scale);
    const numerator = scaled / divisor;
    const denominator = scale / divisor;
    if (denominator <= 100) {
      if (numerator === denominator) return "Evens";
      return `${numerator}/${denominator}`;
    }
  }
  return `${formatOdds(profit)}/1`;
}

export function formatPermutationOdds(total) {
  if (!total.complete) return "Total odds: incomplete";
  return `Total odds: ${formatAddedOddsFraction(total.sum)}`;
}

/**
 * Parse a stake in pounds. Blank, negative, or invalid values return null.
 * A blank is never treated as zero.
 * @param {unknown} raw
 */
export function parseStake(raw) {
  const text = String(raw ?? "").trim().replace(/^£\s*/, "").replace(",", ".");
  if (!text) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

export function formatPounds(value) {
  return `£${formatOdds(value)}`;
}

/**
 * Returns for one acca at the template stake.
 * Return (added odds) = stake × summed decimal odds.
 * Bookmaker return = stake × product of the decimal odds.
 * Either figure is incomplete when the stake is empty or any odds are blank.
 */
export function permutationReturns(matches, picks, stakeRaw) {
  const { sum, product, complete: oddsComplete } = lineOdds(matches, picks);
  const stake = parseStake(stakeRaw);
  const complete = oddsComplete && stake != null;

  return {
    complete,
    oddsComplete,
    stake,
    addedOdds: sum,
    bookmakerOdds: product,
    addedReturn: complete ? stake * sum : null,
    bookmakerReturn: complete ? stake * product : null,
  };
}

/** Aggregate every acca without enumerating the Cartesian product. */
export function templateReturns(matches, stakeRaw) {
  const stake = parseStake(stakeRaw);
  const count = permutationCount(matches);
  const outlay = stake == null ? null : stake * count;
  const incomplete = { outlay, addedReturn: null, bookmakerReturn: null };
  if (stake == null || count === 0) return incomplete;

  let added = 0;
  let bookmaker = 1;
  for (const match of matches) {
    const outcomes = enabledOutcomes(match);
    let sum = 0;
    for (const outcome of outcomes) {
      const odds = parseOdds(match.odds?.[outcome]);
      if (odds == null) return incomplete;
      sum += odds;
    }
    // Each price appears once for every combination of the other matches.
    added += sum * (count / outcomes.length);
    // Expanding the product of the sums gives exactly the individual accas.
    bookmaker *= sum;
  }
  return { outlay, addedReturn: stake * added, bookmakerReturn: stake * bookmaker };
}

export function formatAddedReturn(result) {
  if (!result.complete) return "Return (added odds): incomplete";
  return `Return (added odds): ${formatPounds(result.addedReturn)}`;
}

export function formatBookmakerReturn(result) {
  if (!result.complete) return "Bookmaker return: incomplete";
  return `Bookmaker return: ${formatPounds(result.bookmakerReturn)}`;
}

export function formatAccaMoney(matches, picks, stakeRaw) {
  const result = permutationReturns(matches, picks, stakeRaw);
  const total = { complete: result.oddsComplete, sum: result.addedOdds };
  return {
    complete: result.complete,
    oddsComplete: result.oddsComplete,
    lines: [formatPermutationOdds(total), formatAddedReturn(result), formatBookmakerReturn(result)],
  };
}
