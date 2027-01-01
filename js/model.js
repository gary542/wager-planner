import { OUTCOMES } from "./permutations.js?v=fr4";
import { normaliseOdds } from "./odds.js?v=fr4";

export function createId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return `m-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function defaultOutcomes() {
  return { W: true, D: true, L: true };
}

/**
 * @param {Partial<{ id: string, kickoff: string, home: string, away: string, league: string, outcomes: Record<string, boolean>, odds: Record<string, string> }>} input
 */
export function createMatch(input = {}) {
  const outcomes = defaultOutcomes();
  for (const outcome of OUTCOMES) {
    if (input.outcomes && typeof input.outcomes[outcome] === "boolean") {
      outcomes[outcome] = input.outcomes[outcome];
    }
  }

  return {
    id: input.id || createId(),
    kickoff: String(input.kickoff || "").trim(),
    home: String(input.home || "").trim(),
    away: String(input.away || "").trim(),
    league: String(input.league || "").trim(),
    outcomes,
    odds: normaliseOdds(input.odds),
  };
}

export function sortMatches(matches) {
  return [...matches].sort((a, b) => {
    const time = a.kickoff.localeCompare(b.kickoff);
    if (time !== 0) return time;
    return `${a.home} ${a.away}`.localeCompare(`${b.home} ${b.away}`, "en-GB");
  });
}

export function validateMatchInput(input) {
  const errors = [];
  if (!String(input.kickoff || "").trim()) errors.push("Kick-off time is required.");
  if (!String(input.home || "").trim()) errors.push("Home team is required.");
  if (!String(input.away || "").trim()) errors.push("Away team is required.");
  return errors;
}

export function createSampleUnusedMatches() {
  const rows = [
    { kickoff: "14:00", home: "Bench Sample", away: "Reserve Demo", league: "Sample unused" },
    { kickoff: "16:15", home: "Spare Town", away: "Alternate Athletic", league: "Sample unused" },
    { kickoff: "18:00", home: "Swap City", away: "Exchange Rovers", league: "Sample unused" },
  ];
  return sortMatches(rows.map((row) => createMatch(row)));
}

/**
 * Fictional sample card for first load. Not real fixtures.
 */
export function createSampleDay() {
  const rows = [
    { kickoff: "12:30", home: "Northbridge Sample", away: "Harbour Demo", league: "Sample League" },
    { kickoff: "15:00", home: "Paper Town", away: "Pen Athletic", league: "Sample League" },
    { kickoff: "15:00", home: "Coupon City", away: "Slip Rovers", league: "Sample Cup" },
    { kickoff: "17:30", home: "Layout United", away: "Margin Wanderers", league: "Sample League" },
    { kickoff: "19:45", home: "Stage One FC", away: "Placeholder Albion", league: "Sample League" },
  ];

  return {
    isSample: true,
    matches: sortMatches(rows.map((row) => createMatch(row))),
    unusedMatches: createSampleUnusedMatches(),
  };
}

export function emptyDay() {
  return { isSample: false, matches: [], unusedMatches: [] };
}
