import { createId, createMatch, defaultOutcomes, sortMatches } from "./model.js?v=fr4";
import { normaliseOdds, storedOddsValue } from "./odds.js?v=fr4";
import { OUTCOMES } from "./permutations.js?v=fr4";
import { analysePairLimits } from "./pairLimits.js?v=fr4";

export function templateName(index) {
  return `Template ${index + 1}`;
}

export function createTemplate(matches = [], index = 0, stake = "") {
  return {
    id: createId(),
    name: templateName(index),
    stake: String(stake ?? "").trim(),
    matches: sortMatches(matches.map((match) => createMatch(match))),
  };
}

export function matchIdsInTemplates(templates) {
  const ids = new Set();
  for (const template of templates ?? []) {
    for (const match of template.matches ?? []) {
      ids.add(match.id);
    }
  }
  return ids;
}

export function unusedMatchesForDay(day) {
  const used = matchIdsInTemplates(day.templates);
  return sortMatches((day.unusedMatches ?? []).filter((match) => !used.has(match.id)));
}

function copyMatch(match, outcomes = match.outcomes) {
  return createMatch({ ...match, outcomes });
}

function mapMatchCopies(day, matchId, updater) {
  return {
    ...day,
    unusedMatches: (day.unusedMatches ?? []).map((match) => (match.id === matchId ? updater(match) : match)),
    templates: (day.templates ?? []).map((template) => ({
      ...template,
      matches: template.matches.map((match) => (match.id === matchId ? updater(match) : match)),
    })),
  };
}

/**
 * Build a v2 day from either a stage 1/2 day (`matches`) or a templates day.
 * Existing Template 1 choices are preserved. Sample days migrated from the old
 * shape also receive labelled unused matches so a swap can be tried.
 *
 * @param {object} day
 * @param {{ sampleUnused?: object[] }} [options]
 */
export function migrateDay(day, options = {}) {
  if (!day || typeof day !== "object") {
    return emptyTemplatesDay();
  }

  if (Array.isArray(day.templates)) {
    return normaliseTemplatesDay(day);
  }

  const matches = Array.isArray(day.matches) ? day.matches.map((match) => createMatch(match)) : [];
  const unusedSource = Array.isArray(day.unusedMatches) && day.unusedMatches.length > 0
    ? day.unusedMatches
    : day.isSample && Array.isArray(options.sampleUnused)
      ? options.sampleUnused
      : [];
  const unused = unusedSource.map((match) => createMatch(match));

  const template = createTemplate(matches, 0);
  return {
    isSample: Boolean(day.isSample),
    unusedMatches: sortMatches(unused),
    templates: [template],
    activeTemplateId: template.id,
  };
}

function catalogMatches(day) {
  const byId = new Map();
  for (const match of day.unusedMatches ?? []) {
    byId.set(match.id, createMatch(match));
  }
  for (const template of day.templates ?? []) {
    for (const match of template.matches ?? []) {
      if (!byId.has(match.id)) {
        byId.set(match.id, createMatch({ ...match, outcomes: defaultOutcomes() }));
      }
    }
  }
  return byId;
}

function oddsAreBlank(odds) {
  return OUTCOMES.every((outcome) => !String(odds?.[outcome] ?? "").trim());
}

/**
 * Keep one set of odds per match id. If copies disagree, prefer a copy that
 * already has prices over a blank one.
 */
function syncSharedOdds(day) {
  const chosen = new Map();

  const consider = (match) => {
    if (!match?.id) return;
    const odds = normaliseOdds(match.odds);
    if (!chosen.has(match.id) || (oddsAreBlank(chosen.get(match.id)) && !oddsAreBlank(odds))) {
      chosen.set(match.id, odds);
    }
  };

  for (const match of day.unusedMatches ?? []) consider(match);
  for (const template of day.templates ?? []) {
    for (const match of template.matches ?? []) consider(match);
  }

  const apply = (match) => createMatch({ ...match, odds: chosen.get(match.id) ?? match.odds });
  return {
    ...day,
    unusedMatches: (day.unusedMatches ?? []).map(apply),
    templates: (day.templates ?? []).map((template) => ({
      ...template,
      matches: (template.matches ?? []).map(apply),
    })),
  };
}

export function normaliseTemplatesDay(day) {
  const synced = syncSharedOdds(day);
  const templates = (synced.templates ?? []).map((template, index) => ({
    id: template.id || createId(),
    name: template.name || templateName(index),
    stake: String(template.stake ?? "").trim(),
    matches: sortMatches((template.matches ?? []).map((match) => createMatch(match))),
  }));

  if (templates.length === 0) {
    templates.push(createTemplate([], 0));
  }

  const used = matchIdsInTemplates(templates);
  const unusedMatches = sortMatches(
    [...catalogMatches({ ...synced, templates }).values()].filter((match) => !used.has(match.id)),
  );

  const activeTemplateId = templates.some((template) => template.id === synced.activeTemplateId)
    ? synced.activeTemplateId
    : templates[0].id;

  return {
    isSample: Boolean(synced.isSample),
    // Frozen prices and fixtures must never enter the live match catalogue.
    snapshots: Array.isArray(day.snapshots) ? day.snapshots : [],
    unusedMatches,
    templates,
    activeTemplateId,
  };
}

export function emptyTemplatesDay() {
  const template = createTemplate([], 0);
  return {
    isSample: false,
    unusedMatches: [],
    templates: [template],
    activeTemplateId: template.id,
  };
}

export function getTemplate(day, templateId) {
  return day.templates.find((template) => template.id === templateId) ?? day.templates[0];
}

export function updateTemplateMatches(day, templateId, matches) {
  return normaliseTemplatesDay({
    ...day,
    templates: day.templates.map((template) =>
      template.id === templateId ? { ...template, matches: sortMatches(matches) } : template,
    ),
  });
}

export function toggleTemplateOutcome(day, templateId, matchId, outcome) {
  const template = getTemplate(day, templateId);
  const matches = template.matches.map((match) => {
    if (match.id !== matchId) return match;
    return copyMatch(match, {
      ...match.outcomes,
      [outcome]: match.outcomes[outcome] === false,
    });
  });
  return updateTemplateMatches(day, templateId, matches);
}

/**
 * Odds belong to the match, so the same fixture keeps one set of prices
 * in every template and in the unused pool. On/off choices stay per template.
 */
export function updateMatchOdds(day, matchId, outcome, raw) {
  const value = storedOddsValue(raw);
  return mapMatchCopies(day, matchId, (match) => ({
    ...match,
    odds: { ...match.odds, [outcome]: value },
  }));
}

/** Stake belongs to one template and applies to every acca line in it. */
export function updateTemplateStake(day, templateId, raw) {
  return {
    ...day,
    templates: day.templates.map((template) =>
      template.id === templateId ? { ...template, stake: String(raw ?? "").trim() } : template,
    ),
  };
}

export function addMatchToTemplate(day, templateId, matchInput) {
  const match = createMatch(matchInput);
  const template = getTemplate(day, templateId);
  return updateTemplateMatches(day, templateId, [...template.matches, match]);
}

export function addUnusedMatch(day, matchInput) {
  const match = createMatch({ ...matchInput, outcomes: defaultOutcomes() });
  return normaliseTemplatesDay({
    ...day,
    unusedMatches: [...(day.unusedMatches ?? []), match],
  });
}

export function updateMatchDetails(day, matchId, details) {
  return normaliseTemplatesDay(
    mapMatchCopies(day, matchId, (match) =>
      createMatch({
        ...match,
        kickoff: details.kickoff,
        home: details.home,
        away: details.away,
        league: details.league,
        outcomes: match.outcomes,
        odds: match.odds,
      }),
    ),
  );
}

export function removeMatchFromDay(day, matchId) {
  return normaliseTemplatesDay({
    ...day,
    unusedMatches: (day.unusedMatches ?? []).filter((match) => match.id !== matchId),
    templates: day.templates.map((template) => ({
      ...template,
      matches: template.matches.filter((match) => match.id !== matchId),
    })),
  });
}

/**
 * Keep the source template unchanged. Build the next template from the source
 * matches, swapping one match for an unused match with W/D/L all on.
 */
export function exchangeMatch(day, templateId, outMatchId, inMatchId) {
  const source = getTemplate(day, templateId);
  const outgoing = source.matches.find((match) => match.id === outMatchId);
  const incoming = (day.unusedMatches ?? []).find((match) => match.id === inMatchId);

  if (!outgoing) {
    throw new Error("The match to take out is not in this template.");
  }
  if (!incoming) {
    throw new Error("The replacement match is not in the unused pool.");
  }
  if (source.matches.some((match) => match.id === inMatchId)) {
    throw new Error("That unused match is already in this template.");
  }

  const nextMatches = source.matches
    .filter((match) => match.id !== outMatchId)
    .concat([copyMatch(incoming, defaultOutcomes())]);

  const nextTemplate = createTemplate(nextMatches, day.templates.length);
  return normaliseTemplatesDay({
    ...day,
    unusedMatches: day.unusedMatches.filter((match) => match.id !== inMatchId),
    templates: [...day.templates, nextTemplate],
    activeTemplateId: nextTemplate.id,
  });
}

export function templateHasOverLimitMatch(template) {
  const analysis = analysePairLimits(template.matches);
  return template.matches.some((match, index) =>
    ["W", "D", "L"].some((outcome) => analysis.markedKeys.has(`${index}:${outcome}`)),
  );
}

export function matchInOverLimitPairs(template, matchId, analysis = analysePairLimits(template.matches)) {
  const index = template.matches.findIndex((match) => match.id === matchId);
  if (index < 0) return false;
  return ["W", "D", "L"].some((outcome) => analysis.markedKeys.has(`${index}:${outcome}`));
}

/** Freeze the input data, not the potentially enormous list of routes. */
export function snapshotTemplate(day, templateId) {
  const source = day.templates.find((template) => template.id === templateId);
  if (!source?.matches.length) throw new Error("Choose a template with matches to save.");
  const snapshots = day.snapshots ?? [];
  const number = (snapshots.at(-1)?.number ?? 0) + 1;
  const snapshot = {
    id: createId(),
    number,
    name: `Snapshot ${number} (${source.name})`,
    stake: source.stake,
    matches: source.matches.map((match) => createMatch(match)),
  };
  return { ...day, snapshots: [...snapshots, snapshot] };
}
