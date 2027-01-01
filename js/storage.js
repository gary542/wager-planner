import { toIsoDate, isIsoDate } from "./dates.js?v=fr4";
import { createSampleDay, createSampleUnusedMatches } from "./model.js?v=fr4";
import { emptyTemplatesDay, migrateDay } from "./templates.js?v=fr4";

export const STORAGE_KEY = "gary-wager-planner:v1";
export const STORAGE_VERSION = 3;

function defaultState() {
  return {
    version: STORAGE_VERSION,
    selectedDate: toIsoDate(),
    days: {},
  };
}

function readRaw(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function migrateStoredDay(day) {
  return migrateDay(day, {
    sampleUnused: day?.unusedMatches?.length ? day.unusedMatches : createSampleUnusedMatches(),
  });
}

/**
 * Load planner state. On first visit, seed today with the labelled sample day.
 * Stage 1/2 saves are migrated so existing matches become Template 1.
 * Version 3 keeps odds as decimal strings and adds a blank stake on each template.
 * @param {Storage} storage
 */
export function loadState(storage) {
  const parsed = readRaw(storage);
  const state = restoreState(parsed);
  if (parsed?.version !== STORAGE_VERSION) saveState(storage, state);
  return state;
}

export function restoreState(parsed) {
  const today = toIsoDate();

  if (!parsed || (parsed.version !== 1 && parsed.version !== 2 && parsed.version !== 3) || typeof parsed.days !== "object" || parsed.days === null) {
    const state = defaultState();
    state.days[today] = migrateStoredDay(createSampleDay());
    return state;
  }

  const days = {};
  for (const [date, day] of Object.entries(parsed.days)) {
    if (isIsoDate(date)) {
      days[date] = migrateStoredDay(day);
    }
  }

  const state = {
    version: STORAGE_VERSION,
    selectedDate: isIsoDate(parsed.selectedDate) ? parsed.selectedDate : today,
    days,
  };

  return state;
}

/**
 * @param {Storage} storage
 * @param {{ version: number, selectedDate: string, days: Record<string, object> }} state
 */
export function saveState(storage, state) {
  storage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      version: STORAGE_VERSION,
      selectedDate: state.selectedDate,
      days: state.days,
    }),
  );
}

export function getDay(state, isoDate) {
  return state.days[isoDate] ? migrateStoredDay(state.days[isoDate]) : emptyTemplatesDay();
}

export function setDay(state, isoDate, day) {
  state.days[isoDate] = migrateStoredDay(day);
  return state.days[isoDate];
}
