import { formatWageringDay, toIsoDate } from "./dates.js?v=fr1";
import { createMatch, createSampleDay, sortMatches, validateMatchInput } from "./model.js?v=fr1";
import {
  DEFAULT_PAGE_SIZE,
  OUTCOME_LABELS,
  OUTCOMES,
  getPermutationPage,
  iteratePermutations,
  permutationCount,
  permutationExplanation,
} from "./permutations.js?v=fr1";
import {
  PAIR_REPEAT_LIMIT,
  analysePairLimits,
  outcomeKey,
  permutationRowMarks,
} from "./pairLimits.js?v=fr1";
import { getDay, loadState, saveState, setDay } from "./storage.js?v=fr1";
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
  updateTemplateStake,
} from "./templates.js?v=fr1";
import {
  displayOdds,
  formatAddedReturn,
  formatBookmakerReturn,
  formatPermutationOdds,
  formatPounds,
  parseOdds,
  parseStake,
  permutationOddsTotal,
  permutationReturns,
  storedOddsValue,
} from "./odds.js?v=fr1";
import { unusedOutcomesForTemplate } from "./unusedOutcomes.js?v=fr1";
import {
  assignSegmentSlots,
  formatRouteCountLabel,
  formatRouteLabel,
  formatRouteText,
  permutationAt,
  resolveHighlight,
  routeColour,
  spreadSlots,
} from "./routes.js?v=fr1";
import {
  assignOverlaySegmentSlots,
  assignSkipLaneSlots,
  matchMembershipLabel,
  mergeOverlayMatches,
  overlayHopPoints,
  overlayRouteColour,
  overlayRouteCount,
  resolveOverlayHighlight,
  skippedOverlayMatchIds,
  templateLineDash,
  templateLineStyleName,
  templateRouteHops,
} from "./overlay.js?v=fr1";

const storage = window.localStorage;
let state = loadState(storage);
let editingId = null;
const listState = new Map();
const overlayUi = {
  open: false,
  checkedIds: null,
  mutedIds: new Set(),
  highlight: null,
  page: 1,
};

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

function fillAccaMoney(block, matches, picks, stake) {
  const total = permutationOddsTotal(matches, picks);
  const result = permutationReturns(matches, picks, stake);
  const lines = [
    [formatPermutationOdds(total), !total.complete],
    [formatAddedReturn(result), !result.complete],
    [formatBookmakerReturn(result), !result.complete],
  ];
  block.replaceChildren();
  for (const [text, incomplete] of lines) {
    const row = document.createElement("span");
    row.className = incomplete ? "perm-odds is-incomplete" : "perm-odds";
    row.textContent = text;
    block.append(row);
  }
}

function accaMoneyBlock(matches, picks, stake) {
  const block = document.createElement("span");
  block.className = "acca-money";
  block.dataset.picks = picks.join("");
  fillAccaMoney(block, matches, picks, stake);
  return block;
}

function templateStakeTotals(template) {
  const stake = parseStake(template.stake);
  const count = permutationCount(template.matches);
  if (stake == null) {
    return {
      outlay: "Total outlay: incomplete",
      added: "Total return (added odds): incomplete",
      bookmaker: "Total bookmaker return: incomplete",
      complete: false,
    };
  }
  if (count === 0) {
    return {
      outlay: `Total outlay: ${formatPounds(0)}`,
      added: "Total return (added odds): incomplete",
      bookmaker: "Total bookmaker return: incomplete",
      complete: false,
    };
  }

  let added = 0;
  let bookmaker = 0;
  for (const picks of iteratePermutations(template.matches)) {
    const result = permutationReturns(template.matches, picks, template.stake);
    if (!result.complete) {
      return {
        outlay: `Total outlay: ${formatPounds(stake * count)}`,
        added: "Total return (added odds): incomplete",
        bookmaker: "Total bookmaker return: incomplete",
        complete: false,
      };
    }
    added += result.addedReturn;
    bookmaker += result.bookmakerReturn;
  }

  return {
    outlay: `Total outlay: ${formatPounds(stake * count)}`,
    added: `Total return (added odds): ${formatPounds(added)}`,
    bookmaker: `Total bookmaker return: ${formatPounds(bookmaker)}`,
    complete: true,
  };
}

function fillStakeFigures(figures, template) {
  const totals = templateStakeTotals(template);
  figures.replaceChildren();
  for (const text of [totals.outlay, totals.added, totals.bookmaker]) {
    const line = document.createElement("p");
    line.className = totals.complete || text.startsWith("Total outlay: £") ? "stake-figure" : "stake-figure is-incomplete";
    line.textContent = text;
    figures.append(line);
  }
}

function renderStakePanel(template) {
  const wrap = document.createElement("div");
  wrap.className = "stake-panel";
  wrap.dataset.templateId = template.id;

  const label = document.createElement("label");
  label.className = "stake-field";
  const caption = document.createElement("span");
  caption.textContent = "Stake (£)";
  const input = document.createElement("input");
  input.type = "text";
  input.inputMode = "decimal";
  input.className = "stake-input";
  input.autocomplete = "off";
  input.placeholder = "0.00";
  input.value = template.stake ?? "";
  input.setAttribute("aria-label", `Stake in pounds for ${template.name}`);
  input.addEventListener("input", () => {
    const next = updateTemplateStake(currentDay(), template.id, input.value);
    setDay(state, state.selectedDate, next);
    persist();
    refreshStakeFigures(template.id);
  });
  label.append(caption, input);

  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = "This stake applies to every acca line in this template. Total outlay is the stake times the number of accas.";

  const figures = document.createElement("div");
  figures.className = "stake-figures";
  fillStakeFigures(figures, getTemplate(currentDay(), template.id));

  wrap.append(label, hint, figures);
  return wrap;
}

function refreshStakeFigures(templateId) {
  const day = currentDay();
  const template = getTemplate(day, templateId);
  const panel = document.querySelector(`.template-panel[data-template-id="${CSS.escape(templateId)}"]`);
  const figures = panel?.querySelector(".stake-figures");
  if (figures) fillStakeFigures(figures, template);
  panel?.querySelectorAll(".acca-money").forEach((block) => {
    fillAccaMoney(block, template.matches, [...(block.dataset.picks || "")], template.stake);
  });
}

function markCustom(day) {
  return { ...day, isSample: false };
}

function listUi(templateId) {
  if (!listState.has(templateId)) {
    listState.set(templateId, { open: false, page: 1, routePage: 1, routePicks: null });
  }
  return listState.get(templateId);
}

function currentHighlight(template) {
  const ui = listUi(template.id);
  const route = resolveHighlight(template.matches, ui.routePicks);
  ui.routePicks = route.picks;
  return route;
}

function colourSwatch(index, total) {
  const swatch = document.createElement("span");
  swatch.className = "route-swatch";
  swatch.style.background = routeColour(index, total).css;
  swatch.setAttribute("aria-hidden", "true");
  return swatch;
}

function highlightRoute(templateId, index) {
  const day = currentDay();
  const template = getTemplate(day, templateId);
  const picks = permutationAt(template.matches, index);
  if (!picks) return;
  const ui = listUi(templateId);
  ui.routePicks = picks;
  ui.page = Math.floor(index / DEFAULT_PAGE_SIZE) + 1;
  ui.routePage = Math.floor(index / DEFAULT_PAGE_SIZE) + 1;
  render();
}

function toggleRoute(templateId, index) {
  const day = currentDay();
  const template = getTemplate(day, templateId);
  const highlight = currentHighlight(template);
  if (highlight.index === index) {
    listUi(templateId).routePicks = null;
    render();
    return;
  }
  highlightRoute(templateId, index);
}

function stepRoute(templateId, delta) {
  const day = currentDay();
  const template = getTemplate(day, templateId);
  const highlight = currentHighlight(template);
  if (highlight.total === 0) return;
  if (highlight.index < 0) {
    highlightRoute(templateId, delta < 0 ? highlight.total - 1 : 0);
    return;
  }
  const next = highlight.index + delta;
  if (next < 0 || next >= highlight.total) return;
  highlightRoute(templateId, next);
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
  scheduleRouteDraw();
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

function checkedOverlayTemplates(day) {
  const ids = overlayUi.checkedIds ?? day.templates.map((template) => template.id);
  return day.templates.filter((template) => ids.includes(template.id));
}

function renderTemplates(day) {
  els.templateTabs.replaceChildren();
  els.templatePanels.replaceChildren();
  els.templatePanels.classList.toggle("is-side-by-side", !overlayUi.open && day.templates.length > 1);

  for (const template of day.templates) {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = "template-tab";
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-selected", !overlayUi.open && template.id === day.activeTemplateId ? "true" : "false");
    tab.textContent = template.name;
    tab.addEventListener("click", () => {
      overlayUi.open = false;
      updateDay({ ...currentDay(), activeTemplateId: template.id });
    });
    els.templateTabs.append(tab);
    const panel = renderTemplatePanel(day, template);
    if (overlayUi.open) panel.hidden = true;
    els.templatePanels.append(panel);
  }

  const overlayTab = document.createElement("button");
  overlayTab.type = "button";
  overlayTab.className = "template-tab";
  overlayTab.setAttribute("role", "tab");
  overlayTab.setAttribute("aria-selected", overlayUi.open ? "true" : "false");
  overlayTab.textContent = "Overlay";
  overlayTab.addEventListener("click", () => {
    overlayUi.open = true;
    render();
  });
  els.templateTabs.append(overlayTab);

  if (overlayUi.open) els.templatePanels.append(renderOverlayPanel(day));
}

function renderTemplatePanel(day, template) {
  const analysis = analysePairLimits(template.matches);
  const route = currentHighlight(template);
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
  hint.textContent = "W = home win · D = draw · L = away win. Type odds under each outcome as a fraction such as 5/2, or as a decimal. Odds show as fractions. The same match keeps those odds in every template. A marked outcome shares more than 3 permutations with an outcome from another match.";
  head.append(heading, hint);

  const list = document.createElement("div");
  list.className = "match-list route-stack";
  if (template.matches.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "No matches in this template yet.";
    list.append(empty);
  } else {
    template.matches.forEach((match, matchIndex) => {
      list.append(renderMatchCard(day, template, match, matchIndex, analysis, route));
    });
    const arrows = document.createElement("canvas");
    arrows.className = "route-arrows";
    arrows.setAttribute("aria-hidden", "true");
    list.append(arrows);
    list.addEventListener("click", (event) => onRouteStackClick(event, template.id));
  }

  panel.append(
    head,
    renderStakePanel(template),
    renderRouteControls(template, route),
    list,
    renderRouteList(template, route),
    renderUnusedOutcomes(template),
    renderExchangePanel(day, template),
    renderPairPanel(template.matches, analysis),
    renderPermutations(template, analysis, route),
  );
  return panel;
}

function renderRouteControls(template, route) {
  const wrap = document.createElement("div");
  wrap.className = "route-controls";

  const label = document.createElement("p");
  label.className = "route-label";
  label.textContent =
    route.index >= 0 ? formatRouteLabel(route.index, route.total) : formatRouteCountLabel(route.total);

  const path = document.createElement("p");
  path.className = "route-path";
  const odds = document.createElement("p");
  odds.className = "route-odds perm-odds";

  const summary = document.createElement("div");
  summary.className = "route-summary";
  summary.setAttribute("aria-live", "polite");

  if (route.picks) {
    const heading = document.createElement("p");
    heading.className = "route-highlight-heading";
    heading.append(colourSwatch(route.index, route.total), document.createTextNode(formatRouteLabel(route.index, route.total)));
    label.hidden = true;
    path.textContent = formatRouteText(template.matches, route.picks);
    odds.replaceChildren(accaMoneyBlock(template.matches, route.picks, template.stake));
    summary.append(heading, path, odds);
  } else {
    path.textContent =
      route.total === 0
        ? "No route to show."
        : "Every current route is drawn. Highlight one to follow its colour, outcomes, and Total odds.";
    odds.textContent = "Total odds, returns, and bookmaker returns are shown on each route.";
    summary.append(label, path, odds);
  }

  const actions = document.createElement("div");
  actions.className = "route-actions";
  const prev = document.createElement("button");
  prev.type = "button";
  prev.className = "btn btn-secondary";
  prev.textContent = "Previous route";
  prev.disabled = route.total === 0 || route.index === 0;
  prev.addEventListener("click", () => stepRoute(template.id, -1));
  const next = document.createElement("button");
  next.type = "button";
  next.className = "btn btn-secondary";
  next.textContent = "Next route";
  next.disabled = route.total === 0 || route.index === route.total - 1;
  next.addEventListener("click", () => stepRoute(template.id, 1));
  actions.append(prev, next);

  wrap.append(summary, actions);
  return wrap;
}

function renderRouteList(template, highlight) {
  const wrap = document.createElement("div");
  wrap.className = "route-list-block";
  const heading = document.createElement("h3");
  heading.textContent = "Route list";
  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = "Each route has its own colour. Tap a route to highlight it, and tap it again to show every route equally.";
  wrap.append(heading, hint);

  const ui = listUi(template.id);
  const page = getPermutationPage(template.matches, ui.routePage, DEFAULT_PAGE_SIZE);
  ui.routePage = page.page;
  const status = document.createElement("p");
  status.className = "hint";
  status.textContent =
    page.total === 0
      ? "No routes to show."
      : `Showing ${page.start.toLocaleString("en-GB")}–${page.end.toLocaleString("en-GB")} of ${page.total.toLocaleString("en-GB")}.`;
  wrap.append(status);

  if (page.total === 0) return wrap;

  const list = document.createElement("ol");
  list.className = "route-text-list";
  page.items.forEach((picks, index) => {
    const routeIndex = page.start - 1 + index;
    const selected = highlight.index === routeIndex;
    const item = document.createElement("li");
    item.className = selected ? "is-selected-route" : "";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "route-text-button";
    button.setAttribute("aria-pressed", selected ? "true" : "false");
    const title = document.createElement("span");
    title.className = "route-text-title";
    title.append(
      colourSwatch(routeIndex, page.total),
      document.createTextNode(formatRouteLabel(routeIndex, page.total)),
    );
    const text = document.createElement("span");
    text.className = "route-text-path";
    text.textContent = formatRouteText(template.matches, picks);
    button.append(title, text, accaMoneyBlock(template.matches, picks, template.stake));
    button.addEventListener("click", () => toggleRoute(template.id, routeIndex));
    item.append(button);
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
    ui.routePage -= 1;
    render();
  });
  const next = document.createElement("button");
  next.type = "button";
  next.className = "btn btn-secondary";
  next.textContent = "Next";
  next.disabled = page.pageCount === 0 || page.page >= page.pageCount;
  next.addEventListener("click", () => {
    ui.routePage += 1;
    render();
  });
  pager.append(prev, next);
  wrap.append(list, pager);
  return wrap;
}

function renderMatchCard(day, template, match, matchIndex, analysis, route) {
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
    const onRoute = Boolean(route?.picks) && route.picks[matchIndex] === outcome;
    const box = document.createElement("div");
    box.className = onRoute ? "outcome-box is-on-route" : "outcome-box";
    box.dataset.outcome = outcome;

    const button = document.createElement("button");
    button.type = "button";
    button.className = [
      "outcome",
      overLimit ? "is-over-limit" : "",
      onRoute ? "is-on-route" : "",
    ]
      .filter(Boolean)
      .join(" ");
    button.dataset.outcome = outcome;
    button.setAttribute("aria-pressed", on ? "true" : "false");
    button.setAttribute(
      "aria-label",
      `${outcome}, ${OUTCOME_LABELS[outcome]} for ${matchLabel(match)}, ${on ? "included" : "turned off"}${overLimit ? ", over the repeat limit" : ""}${onRoute ? ", on the current route" : ""}`,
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
    odds.inputMode = "text";
    odds.autocomplete = "off";
    odds.placeholder = "5/2";
    odds.value = displayOdds(match.odds?.[outcome] ?? "");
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
      if (parsed == null) return;
      const stored = storedOddsValue(odds.value);
      odds.value = displayOdds(stored);
      const next = updateMatchOdds(currentDay(), match.id, outcome, stored);
      setDay(state, state.selectedDate, next);
      persist();
      refreshOddsFields(match.id, outcome, odds);
      refreshPermutationOdds();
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
      const oddsText = parsed == null ? "" : ` · odds ${displayOdds(item.odds)}`;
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

function renderPermutations(template, analysis, route) {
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
  hint.textContent = "Each permutation has the same colour as its route. Tap a permutation to highlight that route, and tap it again to clear the highlight. Total odds add the prices of the outcomes on that line and show that sum as a fraction. Return (added odds) uses that sum. Bookmaker return multiplies the prices. Marked outcomes share more than 3 permutations with another outcome on that same line.";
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
    const routeIndex = page.start - 1 + index;
    const label = document.createElement("div");
    label.className = "perm-index";
    label.append(
      colourSwatch(routeIndex, page.total),
      document.createTextNode(`Permutation ${(page.start + index).toLocaleString("en-GB")}`),
    );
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
    const oddsLine = accaMoneyBlock(matches, picks, template.stake);
    const selected = route?.index === routeIndex;
    item.dataset.picks = picks.join("");
    item.className = selected ? "is-selected-route" : "";
    item.addEventListener("click", (event) => {
      if (event.target.closest("button")) return;
      toggleRoute(template.id, routeIndex);
    });
    const show = document.createElement("button");
    show.type = "button";
    show.className = "btn btn-secondary perm-route-button";
    show.textContent = selected ? "Clear highlight" : "Highlight this route";
    show.setAttribute("aria-pressed", selected ? "true" : "false");
    show.addEventListener("click", () => toggleRoute(template.id, routeIndex));
    item.append(label, row, oddsLine, show);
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
    refreshStakeFigures(template.id);
  }
  const overlay = document.querySelector(".overlay-panel");
  overlay?.querySelectorAll(".acca-money").forEach((block) => {
    const template = getTemplate(day, block.dataset.templateId);
    if (!template) return;
    fillAccaMoney(block, template.matches, [...(block.dataset.picks || "")], template.stake);
  });
}

function scheduleRouteDraw() {
  requestAnimationFrame(() => {
    drawAllRoutes();
    requestAnimationFrame(drawAllRoutes);
  });
}

function drawAllRoutes() {
  const day = currentDay();
  if (overlayUi.open) {
    const panel = document.querySelector(".overlay-panel");
    if (panel && panel.getClientRects().length > 0) drawOverlayRoutes(panel, day);
    return;
  }
  for (const template of day.templates) {
    const panel = document.querySelector(`.template-panel[data-template-id="${CSS.escape(template.id)}"]`);
    if (!panel || panel.getClientRects().length === 0) continue;
    drawTemplateRoute(panel, template);
  }
}

function drawTemplateRoute(panel, template) {
  const stack = panel.querySelector(".route-stack");
  const canvas = stack?.querySelector(".route-arrows");
  if (!stack || !canvas) return;

  const routes = [...iteratePermutations(template.matches)];

  const width = stack.clientWidth;
  const height = stack.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  stack.routeHits = [];

  if (routes.length === 0 || template.matches.length < 2) return;

  const geometry = measureRouteGeometry(stack, template.matches);
  if (!geometry) return;

  const segments = assignSegmentSlots(routes);
  const highlight = currentHighlight(template);
  const drawn = routes.map((picks, routeIndex) => ({
    routeIndex,
    hops: routeHops(segments[routeIndex], geometry),
  }));

  const paintOrder = drawn.filter((route) => route.routeIndex !== highlight.index);
  const highlighted = drawn.find((route) => route.routeIndex === highlight.index);
  if (highlighted) paintOrder.push(highlighted);

  for (const route of paintOrder) {
    if (!route.hops) continue;
    const colour = routeColour(route.routeIndex, routes.length).css;
    const active = route.routeIndex === highlight.index;
    const faded = highlight.index >= 0 && !active;
    const dense = routes.length > 24;
    ctx.globalAlpha = active ? 1 : faded ? 0.18 : dense ? 0.84 : 1;
    ctx.strokeStyle = colour;
    ctx.lineWidth = active ? 5 : dense ? 1.6 : routes.length > 6 ? 3.2 : 3.8;
    ctx.lineCap = "round";
    for (const hop of route.hops) {
      ctx.beginPath();
      ctx.moveTo(hop.from.x, hop.from.y);
      ctx.lineTo(hop.to.x, hop.to.y);
      ctx.stroke();
    }
    stack.routeHits.push({ routeIndex: route.routeIndex, hops: route.hops });
  }
  ctx.globalAlpha = 1;
}

function measureRouteGeometry(stack, matches) {
  const stackRect = stack.getBoundingClientRect();
  const cards = matches.map((match) => stack.querySelector(`.match-card[data-match-id="${CSS.escape(match.id)}"]`));
  if (cards.some((card) => !card)) return null;

  return cards.map((card) => {
    const boxes = {};
    for (const outcome of OUTCOMES) {
      const button = card.querySelector(`.outcome[data-outcome="${outcome}"]`);
      if (!button) return null;
      const rect = button.getBoundingClientRect();
      boxes[outcome] = {
        left: rect.left - stackRect.left,
        right: rect.right - stackRect.left,
        top: rect.top - stackRect.top,
        bottom: rect.bottom - stackRect.top,
      };
    }
    return { boxes };
  });
}

function routeHops(segments, geometry) {
  if (!segments || geometry.some((card) => !card)) return null;
  return segments.map((segment, hop) => {
    const fromBox = geometry[hop].boxes[segment.from];
    const toBox = geometry[hop + 1].boxes[segment.to];
    const inset = Math.min(10, (fromBox.right - fromBox.left) * 0.18);
    return {
      from: {
        x: spreadSlots(segment.count, fromBox.left + inset, fromBox.right - inset)[segment.slot],
        y: fromBox.bottom,
      },
      to: {
        x: spreadSlots(segment.count, toBox.left + inset, toBox.right - inset)[segment.slot],
        y: toBox.top,
      },
    };
  });
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const length = dx * dx + dy * dy;
  if (length === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function nearestRouteIndex(stack, clientX, clientY) {
  const rect = stack.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  let best = -1;
  let bestDistance = 10;
  for (const route of stack.routeHits || []) {
    for (const hop of route.hops) {
      const distance = distanceToSegment(x, y, hop.from.x, hop.from.y, hop.to.x, hop.to.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = route.routeIndex;
      }
    }
  }
  return best;
}

function onRouteStackClick(event, templateId) {
  if (event.target.closest("button, input, a, select, textarea, label")) return;
  const stack = event.currentTarget;
  const routeIndex = nearestRouteIndex(stack, event.clientX, event.clientY);
  if (routeIndex < 0) return;
  toggleRoute(templateId, routeIndex);
}

function overlayHighlight(day) {
  const chosen = checkedOverlayTemplates(day);
  const resolved = resolveOverlayHighlight(chosen, overlayUi.highlight);
  overlayUi.highlight = resolved ? { templateId: resolved.templateId, picks: resolved.picks } : null;
  return resolved;
}

function toggleOverlayRoute(templateId, picks) {
  const current = overlayUi.highlight;
  const same =
    current &&
    current.templateId === templateId &&
    current.picks.length === picks.length &&
    current.picks.every((outcome, index) => outcome === picks[index]);
  overlayUi.highlight = same ? null : { templateId, picks: [...picks] };
  render();
}

function renderOverlayPanel(day) {
  const panel = document.createElement("section");
  panel.className = "panel template-panel overlay-panel";
  panel.setAttribute("aria-label", "Overlay");

  const head = document.createElement("div");
  head.className = "section-head";
  const heading = document.createElement("h2");
  heading.textContent = "Overlay";
  const hint = document.createElement("p");
  hint.className = "hint";
  hint.textContent = "Read-only view of the chosen templates on one W/D/L stack. Change outcomes in each template's own view.";
  head.append(heading, hint);

  const chooser = document.createElement("div");
  chooser.className = "overlay-chooser";
  const checked = checkedOverlayTemplates(day);
  for (const template of day.templates) {
    const label = document.createElement("label");
    label.className = "overlay-check";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = checked.some((item) => item.id === template.id);
    input.addEventListener("change", () => {
      const next = new Set(checkedOverlayTemplates(day).map((item) => item.id));
      if (input.checked) next.add(template.id);
      else next.delete(template.id);
      overlayUi.checkedIds = [...next];
      overlayUi.highlight = null;
      render();
    });
    label.append(input, document.createTextNode(template.name));
    chooser.append(label);
  }

  const legend = document.createElement("div");
  legend.className = "overlay-legend";
  day.templates.forEach((template, templateIndex) => {
    if (!checked.some((item) => item.id === template.id)) return;
    const button = document.createElement("button");
    button.type = "button";
    button.className = overlayUi.mutedIds.has(template.id) ? "overlay-legend-item is-muted" : "overlay-legend-item";
    button.setAttribute("aria-pressed", overlayUi.mutedIds.has(template.id) ? "false" : "true");
    const sample = document.createElement("span");
    sample.className = "overlay-legend-line";
    sample.style.borderTopStyle = legendLineStyle(templateIndex);
    const text = document.createElement("span");
    text.textContent = `${template.name} · ${templateLineStyleName(templateIndex)} lines · ${permutationCount(template.matches).toLocaleString("en-GB")} routes`;
    button.append(sample, text);
    button.addEventListener("click", () => {
      if (overlayUi.mutedIds.has(template.id)) overlayUi.mutedIds.delete(template.id);
      else overlayUi.mutedIds.add(template.id);
      render();
    });
    legend.append(button);
  });
  const legendNote = document.createElement("p");
  legendNote.className = "hint overlay-legend-note";
  legendNote.textContent = "Line style shows the template. Each route keeps the colour it has in its own template.";

  const highlight = overlayHighlight(day);
  const summary = document.createElement("div");
  summary.className = "route-controls";
  const summaryText = document.createElement("p");
  summaryText.className = "route-label";
  summaryText.setAttribute("aria-live", "polite");
  if (highlight) {
    const template = getTemplate(day, highlight.templateId);
    summaryText.textContent = `${highlight.templateName} · ${formatRouteLabel(highlight.index, highlight.total)}`;
    const path = document.createElement("p");
    path.className = "route-path";
    path.textContent = formatRouteText(template.matches, highlight.picks);
    const odds = accaMoneyBlock(template.matches, highlight.picks, template.stake);
    odds.dataset.templateId = template.id;
    summary.append(summaryText, path, odds);
  } else {
    summaryText.textContent =
      checked.length < 2
        ? "Choose two or more templates to overlay their routes."
        : `${overlayRouteCount(checked.filter((template) => !overlayUi.mutedIds.has(template.id))).toLocaleString("en-GB")} routes drawn. Tap a route to highlight it.`;
    summary.append(summaryText);
  }

  const matches = mergeOverlayMatches(checked);
  const list = document.createElement("div");
  list.className = "match-list route-stack";
  if (checked.length === 0 || matches.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "Choose at least one template to show its matches.";
    list.append(empty);
  } else {
    for (const match of matches) {
      list.append(renderOverlayMatchCard(day, match, checked));
    }
    const canvas = document.createElement("canvas");
    canvas.className = "route-arrows";
    canvas.setAttribute("aria-hidden", "true");
    list.append(canvas);
    list.addEventListener("click", (event) => onOverlayStackClick(event));
  }

  panel.append(head, chooser, legend, legendNote, summary, list, renderOverlayRouteList(day, checked, highlight));
  return panel;
}

function renderOverlayMatchCard(day, match, checked) {
  const card = document.createElement("article");
  card.className = match.memberships.length < checked.length ? "match-card is-partial-match" : "match-card";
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

  const membership = document.createElement("p");
  membership.className = match.memberships.length < checked.length ? "match-flag overlay-membership" : "overlay-membership";
  membership.textContent = matchMembershipLabel(match, checked.length);

  const outcomes = document.createElement("div");
  outcomes.className = "outcomes";
  for (const outcome of OUTCOMES) {
    const onMemberships = match.memberships.filter((item) => item.outcomes?.[outcome] !== false);
    const box = document.createElement("div");
    box.className = "outcome-box";
    box.dataset.outcome = outcome;

    const face = document.createElement("div");
    face.className = "outcome overlay-outcome";
    face.dataset.outcome = outcome;
    face.setAttribute("aria-pressed", onMemberships.length > 0 ? "true" : "false");
    face.textContent = outcome;

    const badges = document.createElement("div");
    badges.className = "overlay-badges";
    for (const item of onMemberships) {
      const badge = document.createElement("span");
      badge.className = "overlay-badge";
      badge.textContent = item.templateName.replace("Template ", "T");
      badge.title = `${item.templateName}: ${outcome} on`;
      badges.append(badge);
    }
    face.append(badges);

    const odds = document.createElement("p");
    odds.className = "odds-readout";
    odds.textContent = displayOdds(match.odds?.[outcome]) || "Odds";
    box.append(face, odds);
    outcomes.append(box);
  }

  card.append(meta, teams, membership, outcomes);
  return card;
}

function overlayRouteEntries(templates) {
  const entries = [];
  for (const template of templates) {
    if (overlayUi.mutedIds.has(template.id)) continue;
    let index = 0;
    for (const picks of iteratePermutations(template.matches)) {
      entries.push({ template, picks, index });
      index += 1;
    }
  }
  return entries;
}

function renderOverlayRouteList(day, checked, highlight) {
  const wrap = document.createElement("div");
  wrap.className = "route-list-block";
  const heading = document.createElement("h3");
  heading.textContent = "Overlay route list";
  wrap.append(heading);

  const entries = overlayRouteEntries(checked);
  const pageCount = Math.max(1, Math.ceil(entries.length / DEFAULT_PAGE_SIZE));
  overlayUi.page = Math.min(Math.max(1, overlayUi.page), pageCount);
  const start = (overlayUi.page - 1) * DEFAULT_PAGE_SIZE;
  const pageEntries = entries.slice(start, start + DEFAULT_PAGE_SIZE);

  const status = document.createElement("p");
  status.className = "hint";
  status.textContent =
    entries.length === 0
      ? "No overlay routes to show."
      : `Showing ${(start + 1).toLocaleString("en-GB")}–${Math.min(entries.length, start + DEFAULT_PAGE_SIZE).toLocaleString("en-GB")} of ${entries.length.toLocaleString("en-GB")}.`;
  wrap.append(status);

  const list = document.createElement("ol");
  list.className = "route-text-list";
  for (const entry of pageEntries) {
    const selected =
      highlight &&
      highlight.templateId === entry.template.id &&
      highlight.picks.every((outcome, index) => outcome === entry.picks[index]);
    const item = document.createElement("li");
    item.className = selected ? "is-selected-route" : "";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "route-text-button";
    button.setAttribute("aria-pressed", selected ? "true" : "false");
    const title = document.createElement("span");
    title.className = "route-text-title";
    const swatch = document.createElement("span");
    swatch.className = "route-swatch";
    swatch.style.background = overlayRouteColour(entry.index, permutationCount(entry.template.matches)).css;
    swatch.setAttribute("aria-hidden", "true");
    title.append(swatch, document.createTextNode(`${entry.template.name} · ${formatRouteLabel(entry.index, permutationCount(entry.template.matches))}`));
    const text = document.createElement("span");
    text.className = "route-text-path";
    text.textContent = formatRouteText(entry.template.matches, entry.picks);
    const odds = accaMoneyBlock(entry.template.matches, entry.picks, entry.template.stake);
    odds.dataset.templateId = entry.template.id;
    button.append(title, text, odds);
    button.addEventListener("click", () => toggleOverlayRoute(entry.template.id, entry.picks));
    item.append(button);
    list.append(item);
  }
  wrap.append(list);
  return wrap;
}

function legendLineStyle(templateIndex) {
  const name = templateLineStyleName(templateIndex);
  if (name === "solid") return "solid";
  if (name === "dotted" || name === "fine dotted") return "dotted";
  return "dashed";
}

function drawOverlayRoutes(panel, day) {
  const stack = panel.querySelector(".route-stack");
  const canvas = stack?.querySelector(".route-arrows");
  if (!stack || !canvas) return;

  const chosen = checkedOverlayTemplates(day);
  const matches = mergeOverlayMatches(chosen);
  const width = stack.clientWidth;
  const height = stack.clientHeight;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  stack.routeHits = [];

  if (matches.length === 0) return;
  const geometry = measureOverlayGeometry(stack, matches);
  if (!geometry) return;

  const highlight = overlayHighlight(day);
  const overlayIds = matches.map((match) => match.id);
  const lane = overlaySkipLane(stack, geometry);
  const pending = [];
  for (const template of chosen) {
    if (overlayUi.mutedIds.has(template.id)) continue;
    const templateIndex = day.templates.findIndex((item) => item.id === template.id);
    const routes = [...iteratePermutations(template.matches)];
    const hopLists = routes.map((picks) => templateRouteHops(template.matches, picks));
    const slots = assignOverlaySegmentSlots(hopLists);
    routes.forEach((picks, routeIndex) => {
      pending.push({
        templateId: template.id,
        templateIndex,
        routeIndex,
        routeCount: routes.length,
        picks,
        segments: slots[routeIndex],
      });
    });
  }

  const skipLists = pending.flatMap((route) =>
    (route.segments ?? []).map((segment) => skippedOverlayMatchIds(overlayIds, segment.fromMatchId, segment.toMatchId)),
  );
  const laneXs = assignSkipLaneSlots(skipLists, lane.left, lane.right);
  let skipCursor = 0;
  const drawn = pending.map((route) => {
    const hops = overlayDrawnHops(route.segments, geometry, overlayIds, laneXs, skipCursor);
    skipCursor += route.segments?.length ?? 0;
    return { ...route, hops };
  });

  const isHighlighted = (route) =>
    highlight &&
    route.templateId === highlight.templateId &&
    route.picks.every((outcome, index) => outcome === highlight.picks[index]);
  const paintOrder = drawn.filter((route) => !isHighlighted(route));
  const activeRoute = drawn.find((route) => isHighlighted(route));
  if (activeRoute) paintOrder.push(activeRoute);

  const dense = drawn.length > 24;
  for (const route of paintOrder) {
    if (!route.hops) continue;
    const active = Boolean(isHighlighted(route));
    const faded = Boolean(highlight) && !active;
    ctx.globalAlpha = active ? 1 : faded ? 0.16 : dense ? 0.84 : 1;
    ctx.strokeStyle = overlayRouteColour(route.routeIndex, route.routeCount).css;
    ctx.lineWidth = active ? 5 : dense ? 1.6 : route.routeCount > 6 ? 3.2 : 3.8;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.setLineDash(templateLineDash(route.templateIndex));
    for (const hop of route.hops) {
      const points = hop.points ?? [hop.from, hop.to];
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (let index = 1; index < points.length; index += 1) {
        ctx.lineTo(points[index].x, points[index].y);
      }
      ctx.stroke();
    }
    stack.routeHits.push({
      templateId: route.templateId,
      picks: route.picks,
      hops: route.hops,
    });
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

function measureOverlayGeometry(stack, matches) {
  const stackRect = stack.getBoundingClientRect();
  const geometry = new Map();
  for (const match of matches) {
    const card = stack.querySelector(`.match-card[data-match-id="${CSS.escape(match.id)}"]`);
    if (!card) return null;
    const boxes = {};
    for (const outcome of OUTCOMES) {
      const face = card.querySelector(`.outcome[data-outcome="${outcome}"]`);
      if (!face) return null;
      const rect = face.getBoundingClientRect();
      boxes[outcome] = {
        left: rect.left - stackRect.left,
        right: rect.right - stackRect.left,
        top: rect.top - stackRect.top,
        bottom: rect.bottom - stackRect.top,
      };
    }
    const cardRect = card.getBoundingClientRect();
    geometry.set(match.id, {
      boxes,
      card: {
        top: cardRect.top - stackRect.top,
        bottom: cardRect.bottom - stackRect.top,
      },
    });
  }
  return geometry;
}

function overlaySkipLane(stack, geometry) {
  let rightEdge = 0;
  for (const card of geometry.values()) {
    for (const outcome of OUTCOMES) {
      rightEdge = Math.max(rightEdge, card.boxes[outcome].right);
    }
  }
  const width = stack.clientWidth;
  const left = Math.min(width - 10, rightEdge + 12);
  const right = Math.max(left + 6, width - 6);
  return { left, right };
}

function skippedRowBounds(geometry, matchIds) {
  return matchIds.map((id) => {
    const boxes = geometry.get(id)?.boxes;
    if (!boxes) return null;
    const faces = OUTCOMES.map((outcome) => boxes[outcome]).filter(Boolean);
    if (faces.length === 0) return null;
    return {
      left: Math.min(...faces.map((box) => box.left)),
      right: Math.max(...faces.map((box) => box.right)),
      top: Math.min(...faces.map((box) => box.top)),
      bottom: Math.max(...faces.map((box) => box.bottom)),
    };
  }).filter(Boolean);
}

function overlayDrawnHops(segments, geometry, overlayIds, laneXs, skipCursor) {
  if (!segments) return null;
  const hops = [];
  segments.forEach((segment, hopIndex) => {
    const fromCard = geometry.get(segment.fromMatchId);
    const toCard = geometry.get(segment.toMatchId);
    const fromBox = fromCard?.boxes?.[segment.from];
    const toBox = toCard?.boxes?.[segment.to];
    if (!fromBox || !toBox) return;
    const inset = Math.min(10, (fromBox.right - fromBox.left) * 0.18);
    const from = {
      x: spreadSlots(segment.count, fromBox.left + inset, fromBox.right - inset)[segment.slot],
      y: fromBox.bottom,
    };
    const to = {
      x: spreadSlots(segment.count, toBox.left + inset, toBox.right - inset)[segment.slot],
      y: toBox.top,
    };
    const skippedIds = skippedOverlayMatchIds(overlayIds, segment.fromMatchId, segment.toMatchId);
    const laneX = laneXs[skipCursor + hopIndex];
    const firstSkipped = geometry.get(skippedIds[0]);
    const lastSkipped = geometry.get(skippedIds[skippedIds.length - 1]);
    const corridor = skippedIds.length === 0
      ? {}
      : {
          enterY: (fromCard.card.bottom + firstSkipped.card.top) / 2,
          exitY: (lastSkipped.card.bottom + toCard.card.top) / 2,
        };
    hops.push({
      from,
      to,
      points: overlayHopPoints(from, to, skippedRowBounds(geometry, skippedIds), laneX, corridor),
    });
  });
  return hops.length === segments.length ? hops : null;
}

function distanceToHop(px, py, hop) {
  const points = hop.points ?? [hop.from, hop.to];
  let best = Infinity;
  for (let index = 0; index < points.length - 1; index += 1) {
    best = Math.min(
      best,
      distanceToSegment(px, py, points[index].x, points[index].y, points[index + 1].x, points[index + 1].y),
    );
  }
  return best;
}

function onOverlayStackClick(event) {
  if (event.target.closest("button, input, a, select, textarea, label")) return;
  const stack = event.currentTarget;
  const rect = stack.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  let best = null;
  let bestDistance = 10;
  for (const route of stack.routeHits || []) {
    for (const hop of route.hops) {
      const distance = distanceToHop(x, y, hop);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = route;
      }
    }
  }
  if (!best) return;
  toggleOverlayRoute(best.templateId, best.picks);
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
  overlayUi.open = false;
  overlayUi.checkedIds = null;
  overlayUi.mutedIds.clear();
  overlayUi.highlight = null;
  overlayUi.page = 1;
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
  overlayUi.open = false;
  overlayUi.checkedIds = null;
  overlayUi.mutedIds.clear();
  overlayUi.highlight = null;
  overlayUi.page = 1;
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

window.addEventListener("resize", scheduleRouteDraw);

render();
