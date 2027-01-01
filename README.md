# Wager planner

Personal soccer wager planner for Gary Westwood. Stage 1 is the paper-style card of the day's matches in **W/D/L** (home win / draw / away win), with each outcome switchable so it drops out of the permutations. Stage 2 marks outcome pairs that share more than 3 permutations. Stage 3 turns that card into Template 1 and lets a match be exchanged for an unused match to make further templates. Stage 4 adds odds under each outcome and a total for every permutation. Stage 5 lists, for each template, the outcomes switched off while another outcome of the same match is still on. Stage 6 draws colour-coded permutation routes down each template's W/D/L boxes.

Later stages can add more of the paper layout. Matches, outcome toggles, permutation counting, and pair-limit marking stay in separate modules so those additions can land without rewriting the core.

## What stage 1 does

- Pick a wagering day (defaults to today).
- Show every match: kick-off, home v away, league if known, and **W / D / L** buttons.
- Tap an outcome to turn it off (crossed out / dimmed). Tap again to turn it back on.
- Live permutation count: the product of the outcomes still on for each match.
- If a match has W, D and L all off, the count is 0, because a permutation needs one outcome from every match.
- View the permutation list, 50 at a time.
- Add, edit, and remove matches by hand.
- Persist each day's matches and on/off state in the browser (`localStorage`).
- First load seeds a **labelled sample day** of fictional teams. It is not a real fixture list.

## What stage 2 does

- Considers every pair of still-on outcomes from two different matches.
- Counts how many current permutations contain both. That count is the product of the still-on outcomes on all the other matches, so the board does not need to list every permutation.
- Marks a pair when the count is **more than 3**. A count of exactly 3 is allowed. The limit lives in `PAIR_REPEAT_LIMIT` in `js/pairLimits.js`.
- Marks the matching W/D/L buttons, lists the over-limit pairs highest count first in pages of 50, and marks those outcomes again in the permutation list.
- Recalculates when outcomes are toggled, matches change, or the day changes. Marking only: permutations are not removed.

## What stage 3 does

- The current card is **Template 1**.
- Unused matches belong to the day but are not in any template.
- Choose a match to take out and an unused match to bring in. The source template stays as it was; the swap creates the next template.
- The incoming match starts with W, D and L on. Each template keeps its own on/off choices.
- Every template has its own pair marks, over-limit list, and permutation count.
- Saved stage 1/2 days migrate so their matches become Template 1.

## What stage 4 does

- Each W, D and L box has a small odds field. Typing odds does not turn the outcome on or off.
- Odds boxes accept a fraction such as 5/2, 11/10 or 100/30, evens or EVS, or a decimal. The box then shows the price as a fraction. Evens is shown as Evens.
- Decimal prices are stored as decimals, so an older save keeps the prices Gary already entered. A saved fraction such as 5/2 is rewritten as the decimal 3.5 on load. The displayed price is unchanged.
- Fraction display rule: a decimal of 2 is Evens. If the decimal is within 0.005 of a common UK bookmaker price, that fraction is shown, so 1.91 shows as 10/11 and 3.5 shows as 5/2. Otherwise the profit, decimal minus 1, is shown as a reduced fraction, so 1.85 shows as 17/20.
- Odds belong to the match, so the same fixture keeps one set of prices in every template. On/off choices stay per template.
- Each permutation **adds** the decimal odds of its outcomes, labelled **Total odds**, to mimic a bet slip. That sum is shown as a fractional price and is not snapped to a nearby bookmaker price. If sum − 1 reduces to a denominator of 100 or less, that reduced fraction is shown, so a sum of 4.25 shows as 13/4. Otherwise the profit is shown to 2 decimal places over 1, so a sum of 10.77 shows as 9.77/1. A sum of 2 shows as Evens. Returns still use the unrounded sum.
- Each template has a stake in pounds. The stake is saved with that template. Total outlay is the stake times the number of accas.
- Every acca line shows **Return (added odds)**, which is stake × the summed decimal odds, and **Bookmaker return**, which is stake × the product of the decimal odds. Both are in pounds to 2 decimal places. The template also shows those two totals across every line.
- If any outcome on that line has no usable odds, or the stake is empty, the total and both returns are shown as incomplete. A blank is never treated as zero.
- Turned-off outcomes stay out of the permutations.
- Odds are saved with the rest of the day. Older saves load with blank odds and a blank stake.

## What stage 5 does

- Each template has its own unused-outcome list, based only on that template's W/D/L choices.
- An outcome is listed when it is switched off in that template and at least one other outcome of the same match is still on.
- If all three outcomes of a match are on, or all three are off, none of them are listed.
- Only matches in that template are considered.
- Each listed outcome shows its match, kick-off, and odds if odds are entered. Matches stay in kick-off order, with a count. An empty list says so.
- The list updates when outcomes are toggled, matches are exchanged, or the template changes.

## What stage 6 does

- The template draws all routes up to 250, including all 243 routes on the five-match sample. Above 250, it draws the current page of 50 routes plus any highlight from another page. Use **Previous** and **Next** under the route list to change pages. Counts, marks, outlay and returns still cover the full card.
- Each route is a straight line from the bottom of its chosen box to the top of the chosen box on the next match. The line goes straight down when the outcome stays the same, and diagonally when it changes. Routes that share a segment are fanned across the box so the colours stay apart.
- The page opens with no highlight. Previous route and Next route step a highlight through the permutations. A highlighted route is thicker and fully opaque, and the others fade.
- Each route's colour appears as a swatch in the permutation list and in the route list, next to that wager, its **Total odds**, and both returns.
- Tap a permutation, a route in the route list, or a drawn route to highlight it. Tap it again to clear the highlight.
- Switched-off outcomes never appear on a route. Each template keeps its own drawing and highlight.
- If the highlighted permutation disappears after a toggle, the highlight clears. When the count is 0, no routes are drawn.
- The highlight stays in the page. It is not added to the saved day.

## Overlay

- The Overlay tab sits beside the template tabs. Tick two or more templates to lay them on one read-only W/D/L stack.
- The stack shows the union of those templates' matches in kick-off order. Each match says which templates include it, and each W/D/L box carries badges for the templates where that outcome is on. A match that is only in one template is marked as that template only.
- The list shows route 1 from each unmuted template, then route 2 from each, and so on. The same 250-route drawing limit applies to the combined view.
- All templates use the same box-to-box style. Each route keeps the colour it has in its own template view. Line style shows the template: Template 1 solid, Template 2 dashed, Template 3 dotted, and so on, as the legend explains. If a template does not include a match, its routes skip that match in the side gap and do not cross that match's W/D/L boxes.
- Tap a route to highlight it and see its template, outcomes, Total odds, and both returns. Each overlay route line uses that template's own stake. Tap a legend entry to mute or restore that template's lines. Outcome changes still happen in each template's own view.
- Overlay choices stay in the page. They are not added to the saved day.

No ads, no analytics, no paid odds or fixtures APIs.

## Large cards

The last match changes fastest in the W/D/L list. The planner uses the number of enabled outcomes at each position to jump directly to a route or page. It never needs the preceding pages to draw a route.

Each enabled price appears in as many lines as there are combinations of the other matches. This gives the added return across all lines. For the bookmaker return, the planner sums the enabled prices for each match, multiplies those sums together, then multiplies by the stake. A missing enabled price still leaves both returns incomplete.

The browser keeps the same saved days and storage key. There is no need to clear site data after updating.

## Run locally

You need Node.js 18 or newer.

```bash
npm start
```

Open [http://localhost:3000](http://localhost:3000).

## Deploy

The live static host can cache `js` and `css` for a week. Each release must use a fresh `?v=` token on `index.html` and on every relative import in `js/*.js`, or a browser can mix a new module with an old cached one.

1. Change `TOKEN` in `scripts/set-version.mjs`.
2. Run `npm run set-version`.
3. Run `npm test`. The cache-version test fails if any asset or import is missing the current token, or uses a different one.
4. Upload the site, including `.htaccess`. That file asks browsers to revalidate `.html`, `.js`, and `.css`.

This release uses token `fr2`.

## Tests

```bash
npm test
```

Large-card tests exercise the first and last pages of a 20-match card (3,486,784,401 routes), off-page highlights, overlay paging and return totals. Other tests cover permutation counting, listing, pagination, pair-limit marking, templates, exchanges, fractional odds, stake returns, unused-outcome lists, permutation routes, overlay match merging, and saving/loading a day.

## Project layout

- `index.html`, `css/styles.css`, `js/app.js` — mobile-first UI
- `js/permutations.js` — count, list, and pagination
- `js/pairLimits.js` — over-limit pair counts and marks
- `js/templates.js` — templates, unused matches, and exchanges
- `js/odds.js` — odds parsing, fractional display, stake returns, and permutation totals
- `js/unusedOutcomes.js` — per-template unused-outcome lists
- `js/routes.js` — mapping a permutation onto its W/D/L route
- `js/overlay.js` — merging chosen templates and skipping matches a template does not include
- `js/model.js` — match records and the sample day
- `js/storage.js` — `localStorage` persistence
- `js/dates.js` — local wagering-day helpers
- `server.js` — tiny static file server
- `scripts/set-version.mjs` — writes the release `?v=` token into `index.html` and `js/*.js`
- `.htaccess` — asks the static host to revalidate HTML, JS, and CSS
- `tests/` — Node test runner

## Outcome labels

The app uses **W/D/L** everywhere:

- **W** — home win
- **D** — draw
- **L** — away win
