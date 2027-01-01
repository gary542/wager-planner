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

## Snapshots and Overlay

1. Use **Save snapshot** on any template before changing it. The snapshot keeps that day’s fixtures, W/D/L choices, odds and stake. You can keep several versions of the same template.
2. Edit the live template or exchange a match to create another one. Open **Overlay** and tick any combination of saved snapshots and live templates. **Show all layers** restores them all.
3. The diagram includes every combination from the visible layers, even while you page through the text list. A route in two layers counts once in each. Tap a legend entry to mute or restore that layer.
4. Use **Show route** with a layer and a route number to highlight a specific combination and see its returns. The text list alternates layers, 50 entries per page.

Snapshots are stored in this browser with their wagering day. A snapshot stores the choices needed to reproduce all routes. Editing or removing a live match leaves the snapshot unchanged. Delete a snapshot from Overlay. Clearing a day or replacing it with sample data also removes that day’s snapshots.

The diagram draws snapshots first and live templates on top. Each layer gets a separate part of each W/D/L box and its own line style. S1, S2 and so on mark snapshots. T1, T2 and so on mark live templates. Different saved prices on a shared match appear beside their layer labels. A rescheduled match has separate rows at the old and new kick-off times.

### Drawing large overlays

- **Individual routes** draws every route in short batches. The progress message shows how many are complete. You can select a route, change layers or switch to grouped lines during drawing.
- **Group shared lines** combines routes that connect the same two outcomes in one layer. Tap a line to see exactly how many combinations use it. **Next on line** and **Previous on line** step through those combinations.
- Overlays with more than 100,000 box-to-box segments start grouped. Choose **Draw every route individually** to draw the full set. With millions of routes this can take a long time. Grouping is immediate because it counts all paths through each connection directly.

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

This release uses token `fr3`.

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
- `js/overlay.js` — match merging, link counts and route navigation
- `js/overlayDrawing.js` — drawing and selecting lines in complete overlays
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
