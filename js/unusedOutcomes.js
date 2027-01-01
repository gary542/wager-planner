import { OUTCOMES } from "./permutations.js?v=fr4";

function isOn(match, outcome) {
  return match?.outcomes?.[outcome] !== false;
}

/**
 * Outcomes switched off in this template while at least one other outcome
 * of the same match is still on. All-on and all-off matches contribute nothing.
 * Only matches in the given template are considered.
 *
 * @param {Array<{ id: string, kickoff: string, home: string, away: string, outcomes: Record<string, boolean>, odds?: Record<string, string> }>} matches
 */
export function unusedOutcomesForTemplate(matches) {
  const groups = [];

  for (const match of matches ?? []) {
    const on = OUTCOMES.filter((outcome) => isOn(match, outcome));
    const off = OUTCOMES.filter((outcome) => !isOn(match, outcome));
    if (on.length === 0 || off.length === 0) continue;

    groups.push({
      matchId: match.id,
      kickoff: match.kickoff,
      home: match.home,
      away: match.away,
      outcomes: off.map((outcome) => ({
        outcome,
        odds: String(match.odds?.[outcome] ?? "").trim(),
      })),
    });
  }

  return {
    groups,
    count: groups.reduce((total, group) => total + group.outcomes.length, 0),
  };
}
