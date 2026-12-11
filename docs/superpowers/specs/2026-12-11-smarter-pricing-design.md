# Smarter pricing: more sold sources, a separate estimate, toy history

Release 3 of 3 agreed on 2026-12-10. User said "Go ahead" 2026-12-11.

## Why
Many vintage toys have no recent eBay sale, so they sit at "Needs price". The family wants the AI to look in more
places, to see a best guess that never inflates the Vault value, and to learn the toy's story and how its price moves.

## Goals
1. **More sold sources** (same ~15¢ lookup, no extra call). The price search now names, in order: eBay sold, Wheeljack's Lab
   (free 1960s–90s toy sales), Heritage, Hake's, LiveAuctioneers, Mercari sold, Ruby Lane, and any auction archive it finds.
   Each saved price shows its site (e.g. "heritage.com"). The item page gets "Check WorthPoint" beside "Check eBay sold"
   (opens WorthPoint's search; needs their subscription to see prices).
2. **Best-guess estimate, never counted.** When the lookup finds no usable sold prices, the same answer includes an estimate:
   low–high plus one sentence of reasoning (e.g. from asking prices, similar toys). Stored apart from sold prices.
   - Item page: an "ESTIMATE · not counted" box under the value card.
   - Vault card: "est. $30–50" in grey instead of "Needs price"; it stays in the Needs price filter.
   - Stats: an **Estimates** tile with their total, beside (never inside) Vault value.
   - Replaced automatically once real sold prices arrive (estimate hidden when sold prices exist).
3. **About this toy.** The same lookup writes 2–4 plain sentences: who made it, when, what makes it collectible or rare.
   Shown on the item page as "About this toy". Families' own Story stays separate. Adds about 1¢.
4. **Price history.** Every time a toy's likely price changes (new prices saved by AI or by hand), a dated snapshot is kept.
   The item page shows "Price checks" (date and likely price, newest first, with an up/down arrow).
5. **Check prices again.** Owned toys get "Check prices again ~15¢": a fresh lookup that adds only new prices
   (same link not added twice), refreshes the estimate and About, and adds a price-history point.

6. **Check many at once** (added by the user before approval). Vault gets a **Select** button: checkboxes on cards,
   **Select all** (everything in the current filter and search), and a bottom bar "Check prices again · N toys · about $X".
   It opens the same run screen as Identify all (estimate first, Start, progress "Toy 3 of 24", Stop, one run at a time,
   re-attaches if you leave). Only owned, identified toys can be selected (not drafts, not sold).

Approved 2026-12-11 with item 6 added.

## Non-goals
Logging in to WorthPoint or any paid site for the user; charts; automatic scheduled re-checks.

## Anti-goals
Estimates or asking prices ever counted in Vault value, Home value or the Sell advice. Duplicate prices from re-checks.

## Approaches
- Separate estimate call vs. same call: same call (no extra cost, one wait).
- About text in the identify step vs. the price step: price step, since it already searches the web.
- History stored on the item (capped at 50 points) vs. a separate file: on the item, simplest to sync.

## Left to the builder
Exact wording of the source list in the prompt; how the arrow looks.
