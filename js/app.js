import { formatWageringDay, toIsoDate } from "./dates.js";
import { createMatch, createSampleDay, sortMatches, validateMatchInput } from "./model.js";
import {
  DEFAULT_PAGE_SIZE,
  OUTCOME_LABELS,
  OUTCOMES,
  getPermutationPage,
  permutationCount,
  permutationExplanation,
} from "./permutations.js";
import {
  PAIR_REPEAT_LIMIT,
  analysePairLimits,
  outcomeKey,
  permutationRowMarks,
} from "./pairLimits.js";
import { getDay, loadState, saveState, setDay } from "./storage.js";
import {
  addMatchToTemplate,
  addUnusedMatch,
  emptyTemplatesDay,
  exchangeMatch,
  getTemplate,
  matchInOverLimitPairs,
  removeMatchFromDay,
  toggleTemplateOutcome,
  unusedMatchesForDay,
  updateMatchDetails,
  updateMatchOdds,
  updateTemplateMatches,
} from "./templates.js";
import { formatPermutationOdds, parseOdds, permutationOddsTotal } from "./odds.js";
import { unusedOutcomesForTemplate } from "./unusedOutcomes.js";

const storage = window.localStorage;
let state = loadState(storage);
let editingId = null;
const listState = new Map();

const els = {
  datePicker: document.getElementById("date-picker"),
  dayLabel: document.getElementById("day-label"),
  sampleBanner: document.getElementById("sample-banner"),
  loadSample: document.getElementById("load-sample"),
  clearDay: document.getElementById("clear-day"),
  form: document.getElementById("match-form"),
  formHeading: document.getElementById("form-heading"),
  formSubmit: document.getElementById("form-submit"),
  formCancel: document.getElementById("form-cancel"),
  formError: document.getElementById("form-error"),
  matchId: document.getElementById("match-id"),
  kickoff: document.getElementById("kickoff"),
  home: document.getElementById("home"),
  away: document.getElementById("away"),
  league: document.getElementById("league"),
  destinationField: document.getElementById("destination-field"),
  destination: document.getElementById("match-destination"),
  unusedList: document.getElementById("unused-list"),
  unusedEmpty: document.getElementById("unused-empty"),
  unusedCount: document.getElementById("unused-count"),
  templateTabs: document.getElementById("template-tabs"),
  templatePanels: document.getElementById("template-panels"),
  stickyCount: document.getElementById("sticky-count"),
  stickyPairs: document.getElementById("sticky-pairs"),
};

function currentDay() {
  return getDay(state, state.selectedDate);
}

function persist() {
  saveState(storage, state);
}

function updateDay(day) {
  setDay(state, state.selectedDate, day);
  persist();
  render();
}

function markCustom(day) {
  return { ...day, isSample: false };
}

function listUi(templateId) {
  if (!listState.has(templateId)) {
    listState.set(templateId, { open: false, page: 1 });
  }
  return listState.get(templateId);
}

function matchLabel(match) {
  return `${match.home} v ${match.away}`;
}

function render() {
  const day = currentDay();
  els.datePicker.value = state.selectedDate;
  els.dayLabel.textContent = formatWageringDay(state.selectedDate);
  els.sampleBanner.hidden = !day.isSample;
  renderDestinationOptions(day);
  renderUnused(day);
  renderTemplates(day);
  renderSticky(day);
}

function renderDestinationOptions(day) {
  const current = els.destination.value;
  els.destination.replaceChildren();
  for (const template of day.templates) {
    const option = document.createElement("option");
    option.value = template.id;
    option.textContent = template.name;
    els.destination.append(option);
  }
  const unused = document.createElement("option");
  unused.value = "unused";
  unused.textContent = "Unused matches";
  els.destination.append(unused);
  if ([...els.destination.options].some((option) => option.value === current)) {
    els.destination.value = current;
  } else {
    els.destination.value = day.activeTemplateId;
  }
}

function renderUnused(day) {
  const unused = unusedMatchesForDay(day);
  els.unusedList.replaceChildren();
  els.unusedEmpty.hidden = unused.length > 0;
  els.unusedCount.textContent = `${unused.length} unused`;

  for (const match of unused) {
    const card = document.createElement("article");
    card.className = "unused-card";
    const meta = document.createElement("div");
    meta.className = "match-meta";
    meta.innerHTML = "";
    const time = document.createElement("span");
    time.textContent = match.kickoff;
    const league = document.createElement("span");
    league.textContent = match.league || "League not set";
    meta.append(time, league);
    const teams = document.createElement("p");
    teams.className = "match-teams";
    teams.textContent = matchLabel(match);
    const toolbar = document.createElement("div");
    toolbar.className = "match-toolbar";
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "btn btn-secondary";
    edit.textContent = "Edit";
    edit.addEventListener("click", () => startEdit(match));
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-danger";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => removeMatch(match));
    toolbar.append(edit, remove);
    card.append(meta, teams, toolbar);
    els.unusedList.append(card);
  }
}

function renderTemplates(day) {
  els.templateTabs.replaceChildren();
  els.templatePanels.replaceChildren();
  els.templatePanels.classList.toggle("is-side-by-side", day.templates.length > 1);

  for (const template of day.templates) {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "template-tab";
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", template.id === day.activeTemplateId ? "true" : "false");
    tab.textContent = template.name;
    tab.addEventListener("click", () => {
      updateDay({ ...day, activeTemplateId: template.id });
    });
    els.templateTabs.append(tab);
    els.templatePanels.append(renderTemplatePanel(day, template));
  }
}

function renderTemplatePanel(day, template) {
  const analysis = analysePairLimits(template.matches);
  const panel = document.createElement("section");
  panel.className = "panel template-panel";
  panel.dataset.templateId = template.id;
  panel.hidden = template.id !== day.activeTemplateId;
  panel.setAttribute("aria-label", template.name);

  const head = document.createElement("div");
  head.className = "section-head";
  const heading = document.createElement("h2");
  heading.textContent = template.name;
  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = "W = home win · D = draw · L = away win. Type odds under each outcome. The same match keeps those odds in every template. A marked outcome shares more than 3 permutations with an outcome from another match.";
  head.append(heading, hint);

  const list = document.createElement("div");
  list.className = "match-list";
  if (template.matches.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "No matches in this template yet.";
    list.append(empty);
  } else {
    template.matches.forEach((match, matchIndex) => {
      list.append(renderMatchCard(day, template, match, matchIndex, analysis));
    });
  }

  panel.append(
    head,
    list,
    renderUnusedOutcomes(template),
    renderExchangePanel(day, template),
    renderPairPanel(template.matches, analysis),
    renderPermutations(template, analysis),
  );
  return panel;
}

function renderMatchCard(day, template, match, matchIndex, analysis) {
  const overLimitMatch = matchInOverLimitPairs(template, match.id);
  const card = document.createElement("article");
  card.className = overLimitMatch ? "match-card is-over-limit-match" : "match-card";
  card.dataset.matchId = match.id;

  const meta = document.createElement("div");
  meta.className = "match-meta";
  const time = document.createElement("span");
  time.textContent = match.kickoff;
  const league = document.createElement("span");
  league.textContent = match.league || "League not set";
  meta.append(time, league);

  const teams = document.createElement("p");
  teams.className = "match-teams";
  teams.textContent = matchLabel(match);

  const outcomes = document.createElement("div");
  outcomes.className = "outcomes";
  outcomes.setAttribute("role", "group");
  outcomes.setAttribute("aria-label", `Outcomes for ${matchLabel(match)} in ${template.name}`);

  for (const outcome of OUTCOMES) {
    const on = match.outcomes[outcome] !== false;
    const overLimit = on && analysis.markedKeys.has(outcomeKey(matchIndex, outcome));
    const box = document.createElement("div");
    box.className = "outcome-box";

    const button = document.createElement("button");
    button.type = "button";
    button.className = overLimit ? "outcome is-over-limit" : "outcome";
    button.dataset.outcome = outcome;
    button.setAttribute("aria-pressed", on ? "true" : "false");
    button.setAttribute(
      "aria-label",
      `${outcome}, ${OUTCOME_LABELS[outcome]} for ${matchLabel(match)}, ${on ? "included" : "turned off"}${overLimit ? ", over the repeat limit" : ""}`,
    );
    button.textContent = outcome;
    if (overLimit) {
      const mark = document.createElement("span");
      mark.className = "over-limit-mark";
      mark.setAttribute("aria-hidden", "true");
      mark.textContent = "!";
      button.append(mark);
    }
    button.addEventListener("click", () => {
      listUi(template.id).page = 1;
      updateDay(toggleTemplateOutcome(currentDay(), template.id, match.id, outcome));
    });

    const odds = document.createElement("input");
    odds.className = "odds-input";
    odds.type = "text";
    odds.inputMode = "decimal";
    odds.autocomplete = "off";
    odds.placeholder = "Odds";
    odds.value = match.odds?.[outcome] ?? "";
    odds.dataset.matchId = match.id;
    odds.dataset.outcome = outcome;
    odds.setAttribute("aria-label", `Odds for ${outcome}, ${OUTCOME_LABELS[outcome]} for ${matchLabel(match)}`);
    odds.addEventListener("click", (event) => event.stopPropagation());
    odds.addEventListener("keydown", (event) => event.stopPropagation());
    odds.addEventListener("input", () => {
      const next = updateMatchOdds(currentDay(), match.id, outcome, odds.value);
      setDay(state, state.selectedDate, next);
      persist();
      refreshOddsFields(match.id, outcome, odds);
      refreshPermutationOdds();
    });
    odds.addEventListener("blur", () => {
      const parsed = parseOdds(odds.value);
      if (parsed != null && odds.value.includes("/")) {
        odds.value = String(parsed);
        const next = updateMatchOdds(currentDay(), match.id, outcome, odds.value);
        setDay(state, state.selectedDate, next);
        persist();
        refreshOddsFields(match.id, outcome, odds);
        refreshPermutationOdds();
      }
    });

    box.append(button, odds);
    outcomes.append(box);
  }

  card.append(meta, teams);
  if (overLimitMatch) {
    const flag = document.createElement("p");
    flag.className = "match-flag";
    flag.textContent = "In over-limit pairs";
    card.append(flag);
  }
  card.append(outcomes);

  const toolbar = document.createElement("div");
  toolbar.className = "match-toolbar";
  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "btn btn-secondary";
  edit.textContent = "Edit";
  edit.addEventListener("click", () => startEdit(match));
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "btn btn-danger";
  remove.textContent = "Remove";
  remove.addEventListener("click", () => removeMatch(match));
  toolbar.append(edit, remove);
  card.append(toolbar);
  return card;
}

function renderUnusedOutcomes(template) {
  const result = unusedOutcomesForTemplate(template.matches);
  const wrap = document.createElement("div");
  wrap.className = "unused-outcomes";
  const head = document.createElement("div");
  head.className = "section-head";
  const heading = document.createElement("h3");
  heading.textContent = `Unused outcomes · ${template.name}`;
  const count = document.createElement("p");
  count.className = "pair-count";
  const word = result.count === 1 ? "outcome" : "outcomes";
  count.textContent = `${result.count.toLocaleString("en-GB")} ${word}`;
  head.append(heading, count);

  const explain = document.createElement("p");
  explain.className = "explain";
  explain.textContent =
    "Outcomes switched off in this template while another outcome of the same match is still on. All-on and all-off matches are left out.";
  wrap.append(head, explain);

  if (result.count === 0) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "No unused outcomes in this template.";
    wrap.append(empty);
    return wrap;
  }

  const list = document.createElement("div");
  list.className = "unused-outcome-list";
  for (const group of result.groups) {
    const block = document.createElement("section");
    block.className = "unused-outcome-group";
    const title = document.createElement("p");
    title.className = "unused-outcome-match";
    title.textContent = `${group.kickoff}  ${group.home} v ${group.away}`;
    const outcomes = document.createElement("ul");
    for (const item of group.outcomes) {
      const row = document.createElement("li");
      const parsed = parseOdds(item.odds);
      const oddsText = parsed == null ? "" : ` · odds ${item.odds}`;
      row.textContent = `${item.outcome} ${OUTCOME_LABELS[item.outcome]}${oddsText}`;
      outcomes.append(row);
    }
    block.append(title, outcomes);
    list.append(block);
  }
  wrap.append(list);
  return wrap;
}

function renderExchangePanel(day, template) {
  const wrap = document.createElement("div");
  wrap.className = "exchange-panel";
  const title = document.createElement("p");
  title.className = "hint";
  title.textContent = "Exchange a match out for an unused match. This keeps the current template and makes a new one.";

  const outLabel = document.createElement("label");
  const outSpan = document.createElement("span");
  outSpan.textContent = "Take out";
  const outSelect = document.createElement("select");
  outSelect.dataset.exchangeOut = template.id;
  for (const match of template.matches) {
    const option = document.createElement("option");
    option.value = match.id;
    const marked = matchInOverLimitPairs(template, match.id) ? " · marked" : "";
    option.textContent = `${match.kickoff} ${matchLabel(match)}${marked}`;
    outSelect.append(option);
  }

  const inLabel = document.createElement("label");
  const inSpan = document.createElement("span");
  inSpan.textContent = "Bring in unused match";
  const inSelect = document.createElement("select");
  inSelect.dataset.exchangeIn = template.id;
  const unused = unusedMatchesForDay(day);
  for (const match of unused) {
    const option = document.createElement("option");
    option.value = match.id;
    option.textContent = `${match.kickoff} ${matchLabel(match)}`;
    inSelect.append(option);
  }

  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-primary";
  button.textContent = "Create next template";
  button.disabled = template.matches.length === 0 || unused.length === 0;
  button.addEventListener("click", () => {
    try {
      const next = exchangeMatch(currentDay(), template.id, outSelect.value, inSelect.value);
      listState.clear();
      updateDay({ ...next, isSample: currentDay().isSample });
    } catch (error) {
      window.alert(error.message);
    }
  });

  outLabel.append(outSpan, outSelect);
  inLabel.append(inSpan, inSelect);
  wrap.append(title, outLabel, inLabel, button);
  return wrap;
}

function renderPairPanel(matches, analysis) {
  const wrap = document.createElement("div");
  wrap.className = "pair-block";
  const head = document.createElement("div");
  head.className = "section-head";
  const heading = document.createElement("h3");
  heading.textContent = "Over-limit pairs";
  const count = document.createElement("p");
  count.className = "pair-count";
  const pairWord = analysis.pairCount === 1 ? "pair" : "pairs";
  count.textContent = `${analysis.pairCount.toLocaleString("en-GB")} ${pairWord}`;
  head.append(heading, count);

  const explain = document.createElement("p");
  explain.className = "explain";
  explain.textContent =
    `A pair is two still-on outcomes from different matches. The shared count is how many current permutations contain both. Pairs with a count of ${PAIR_REPEAT_LIMIT} are allowed; ${PAIR_REPEAT_LIMIT + 1} or more are marked. Nothing is removed automatically.`;

  wrap.append(head, explain);

  if (analysis.pairCount === 0) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "No pair shares more than 3 permutations.";
    wrap.append(empty);
    return wrap;
  }

  const list = document.createElement("ol");
  list.className = "pair-list";
  for (const pair of analysis.pairs) {
    const item = document.createElement("li");
    const names = document.createElement("p");
    names.className = "pair-names";
    names.textContent = `${matchLabel(matches[pair.matchIndexA])} ${pair.outcomeA}  ·  ${matchLabel(matches[pair.matchIndexB])} ${pair.outcomeB}`;
    const shared = document.createElement("p");
    shared.className = "pair-shared";
    const times = pair.count === 1 ? "permutation" : "permutations";
    shared.textContent = `${pair.count.toLocaleString("en-GB")} shared ${times}`;
    item.append(names, shared);
    list.append(item);
  }
  wrap.append(list);
  return wrap;
}

function renderPermutations(template, analysis) {
  const matches = template.matches;
  const ui = listUi(template.id);
  const wrap = document.createElement("div");
  wrap.className = "perm-block";
  const heading = document.createElement("h3");
  heading.textContent = "Permutations";
  const count = permutationCount(matches);
  const countLine = document.createElement("p");
  countLine.className = "count-line";
  const countValue = document.createElement("span");
  countValue.className = "perm-count";
  countValue.textContent = count.toLocaleString("en-GB");
  const countLabel = document.createElement("span");
  countLabel.textContent = count === 1 ? "combination" : "combinations";
  countLine.append(countValue, countLabel);
  const explain = document.createElement("p");
  explain.className = "explain";
  explain.textContent = permutationExplanation(matches);

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "btn btn-secondary";
  toggle.disabled = count === 0;
  if (count === 0) ui.open = false;
  toggle.setAttribute("aria-expanded", ui.open ? "true" : "false");
  toggle.textContent = ui.open ? "Hide permutation list" : "View permutation list";
  toggle.addEventListener("click", () => {
    ui.open = !ui.open;
    render();
  });

  wrap.append(heading, countLine, explain, toggle);

  if (!ui.open) return wrap;

  const listWrap = document.createElement("div");
  listWrap.className = "perm-list-wrap";
  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = "Total odds add the prices of the outcomes on that line. Marked outcomes share more than 3 permutations with another outcome on that same line.";
  const status = document.createElement("p");
  status.className = "hint";
  const page = getPermutationPage(matches, ui.page, DEFAULT_PAGE_SIZE);
  ui.page = page.page;
  status.textContent =
    page.total === 0
      ? "No permutations to show."
      : `Showing ${page.start.toLocaleString("en-GB")}–${page.end.toLocaleString("en-GB")} of ${page.total.toLocaleString("en-GB")}.`;

  const list = document.createElement("ol");
  list.className = "perm-list";
  page.items.forEach((picks, index) => {
    const item = document.createElement("li");
    const label = document.createElement("div");
    label.className = "perm-index";
    label.textContent = `Permutation ${(page.start + index).toLocaleString("en-GB")}`;
    const row = document.createElement("div");
    row.className = "perm-picks";
    const marks = permutationRowMarks(picks, analysis.pairKeys);
    picks.forEach((outcome, matchIndex) => {
      const match = matches[matchIndex];
      const chip = document.createElement("span");
      chip.textContent = `${match.home} ${outcome}`;
      chip.title = `${matchLabel(match)}: ${OUTCOME_LABELS[outcome]}`;
      if (marks[matchIndex]) {
        chip.className = "is-over-limit";
        chip.title += " · over the repeat limit";
      }
      row.append(chip);
    });
    const oddsLine = document.createElement("p");
    oddsLine.className = "perm-odds";
    const total = permutationOddsTotal(matches, picks);
    oddsLine.textContent = formatPermutationOdds(total);
    if (!total.complete) oddsLine.classList.add("is-incomplete");
    item.dataset.picks = picks.join("");
    item.append(label, row, oddsLine);
    list.append(item);
  });

  const pager = document.createElement("div");
  pager.className = "pager";
  const prev = document.createElement("button");
  prev.type = "button";
  prev.className = "btn btn-secondary";
  prev.textContent = "Previous";
  prev.disabled = page.page <= 1;
  prev.addEventListener("click", () => {
    ui.page -= 1;
    render();
  });
  const next = document.createElement("button");
  next.type = "button";
  next.className = "btn btn-secondary";
  next.textContent = "Next";
  next.disabled = page.pageCount === 0 || page.page >= page.pageCount;
  next.addEventListener("click", () => {
    ui.page += 1;
    render();
  });
  pager.append(prev, next);
  listWrap.append(hint, status, list, pager);
  wrap.append(listWrap);
  return wrap;
}

function refreshOddsFields(matchId, outcome, source) {
  const selector = `.odds-input[data-match-id="${CSS.escape(matchId)}"][data-outcome="${outcome}"]`;
  document.querySelectorAll(selector).forEach((input) => {
    if (input !== source && input.value !== source.value) {
      input.value = source.value;
    }
  });
}

function refreshPermutationOdds() {
  const day = currentDay();
  for (const template of day.templates) {
    const panel = document.querySelector(`.template-panel[data-template-id="${CSS.escape(template.id)}"]`);
    const list = panel?.querySelector(".perm-list");
    if (!list) continue;
    list.querySelectorAll("li").forEach((item) => {
      const picks = [...(item.dataset.picks || "")];
      const total = permutationOddsTotal(template.matches, picks);
      const oddsLine = item.querySelector(".perm-odds");
      if (!oddsLine) return;
      oddsLine.textContent = formatPermutationOdds(total);
      oddsLine.classList.toggle("is-incomplete", !total.complete);
    });
  }
}

function renderSticky(day) {
  const template = getTemplate(day, day.activeTemplateId);
  const analysis = analysePairLimits(template.matches);
  els.stickyCount.textContent = permutationCount(template.matches).toLocaleString("en-GB");
  els.stickyPairs.textContent = analysis.pairCount.toLocaleString("en-GB");
}

function startEdit(match) {
  editingId = match.id;
  els.matchId.value = match.id;
  els.kickoff.value = match.kickoff;
  els.home.value = match.home;
  els.away.value = match.away;
  els.league.value = match.league;
  els.formHeading.textContent = "Edit match";
  els.formSubmit.textContent = "Save match";
  els.formCancel.hidden = false;
  els.destinationField.hidden = true;
  els.formError.hidden = true;
  els.kickoff.focus();
}

function resetForm() {
  editingId = null;
  els.form.reset();
  els.matchId.value = "";
  els.formHeading.textContent = "Add a match";
  els.formSubmit.textContent = "Add match";
  els.formCancel.hidden = true;
  els.destinationField.hidden = false;
  els.formError.hidden = true;
}

function removeMatch(match) {
  const ok = window.confirm(`Remove ${matchLabel(match)} from this day?`);
  if (!ok) return;
  if (editingId === match.id) resetForm();
  updateDay(markCustom(removeMatchFromDay(currentDay(), match.id)));
}

els.datePicker.addEventListener("change", () => {
  const next = els.datePicker.value || toIsoDate();
  state.selectedDate = next;
  persist();
  listState.clear();
  resetForm();
  render();
});

els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  const input = {
    kickoff: els.kickoff.value,
    home: els.home.value,
    away: els.away.value,
    league: els.league.value,
  };
  const errors = validateMatchInput(input);
  if (errors.length) {
    els.formError.hidden = false;
    els.formError.textContent = errors.join(" ");
    return;
  }

  const day = currentDay();
  let next;
  if (editingId) {
    next = updateMatchDetails(day, editingId, input);
  } else if (els.destination.value === "unused") {
    next = addUnusedMatch(day, input);
  } else {
    next = addMatchToTemplate(day, els.destination.value || day.activeTemplateId, createMatch(input));
  }

  resetForm();
  updateDay(markCustom(next));
});

els.formCancel.addEventListener("click", () => {
  resetForm();
});

els.loadSample.addEventListener("click", () => {
  const day = currentDay();
  const hasMatches = day.templates.some((template) => template.matches.length > 0) || day.unusedMatches.length > 0;
  if (hasMatches) {
    const ok = window.confirm("Replace this day's matches with the labelled sample day?");
    if (!ok) return;
  }
  resetForm();
  listState.clear();
  updateDay(createSampleDay());
});

els.clearDay.addEventListener("click", () => {
  const day = currentDay();
  const hasMatches = day.templates.some((template) => template.matches.length > 0) || day.unusedMatches.length > 0;
  if (!hasMatches) return;
  const ok = window.confirm("Clear every match on this wagering day?");
  if (!ok) return;
  resetForm();
  listState.clear();
  updateDay(emptyTemplatesDay());
});

if (!state.selectedDate) {
  state.selectedDate = toIsoDate();
}

render();
