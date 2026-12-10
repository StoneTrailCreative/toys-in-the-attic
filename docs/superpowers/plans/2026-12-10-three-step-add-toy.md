# Three-Step Add-a-Toy: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Anyone in the family adds a fully identified and priced toy in three steps: Snap, then Find out what it is, then Check and save.

**Architecture:**
- The decisions (when to auto-price, which comps to keep, how to apply a guess) live in a pure module, `js/ai/flow.js`, with unit tests.
- `js/ui/addflow.js` runs the two guarded AI calls in sequence and renders the single result card. It is used by the Scan screen, drafts and the item page.
- The existing gate (`guardedAiCall`), identify and research modules are reused unchanged.

**Tech Stack:** vanilla ES modules, `node --test`, Dropbox (existing), Anthropic Messages API (existing).

**Spec:** `docs/superpowers/specs/2026-12-10-three-step-add-toy-design.md`

## Global Constraints

- Auto-price only when the best match is `VERY HIGH`, `HIGH` or `MODERATE`.
- Comps kept on "Yes, that's it":
  - `sold` or `auction` with match `exact` or `close` are counted.
  - `asking` is kept as reference (never counted).
  - match `different` is dropped.
- Nothing except a draft (photos and placeholder name) is saved before "Yes, that's it".
- "From his collection" defaults to on.
- Copy uses no exclamation points.
- The visual language is "Modern look v3": violet AI buttons, the white primary button, the mint confirm button.

## Review Focus

1. **The user declines the cap sheet at step 2** (identify or pricing): no crash. A decline at identify leaves the draft; a decline at pricing shows the card without prices and lets the user save the identification.
2. **Identify returns unreadable JSON:** the card says "We couldn't tell. Type the name" with a text field that prices on submit.
3. **Research finds 0 usable comps:** the card shows "No sold prices found yet", and saving still works.
4. **The phone goes offline mid-flow:** an error toast, the draft is kept, and the button can be tapped again.
5. **"Not quite" with a typed name:** prices that name and treats it as user-confirmed.

---

### Task 1: Flow rules (pure)

**Files:**
- Create: `js/ai/flow.js`, `tests/flow.test.js`

**Interfaces:**
- Produces:
  - `shouldAutoPrice(candidate) -> boolean`
  - `keepComps(comps) -> comp[]` (drops `different`; returns stored comp objects `{price, type, date, note, url, source:'ai', added}`)
  - `applyCandidate(item, cand) -> item` (new object: name, maker, year, variant = line + variant, `aiId`, status `owned` if it was a draft)
  - `previewRange(comps) -> {count, low, high} | {count:0}` (same math as `store.valuation`, counted types only)

- [ ] **Step 1: Write failing tests** for each export, using these cases:
  - MODERATE → true, LOW → false
  - `keepComps` on [sold/exact, asking/close, auction/different] returns 2 items, the asking one with `type 'asking'`
  - `applyCandidate` on a draft gives status `owned`, `name` set and `variant` "Space series, red"
  - `previewRange` of sold prices 92, 74, 88, 78 gives low 75, high 90, count 4
- [ ] **Step 2:** Run `npm test` and watch it fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test`. Expected: all pass.
- [ ] **Step 5:** Commit `feat: rules for the three-step flow`.

### Task 2: The three-step UI

**Files:**
- Create: `js/ui/addflow.js`
- Modify: `js/app.js` (Scan "One toy" screen becomes steps 1–3; drafts and item page use **Find out what it is**), `css/app.css` (step dots, result card)

**Interfaces:**
- Consumes: `guardedAiCall`, `callClaude`, `buildIdentifyRequest`, `parseIdentify`, `buildResearchRequest`, `parseComps`, `photoForAi`, and the Task 1 exports.
- Produces:
  - `findOut(item, {onStep}) -> Promise<{cands, pick, found}|null>`: `null` means declined at identify; `found` is `null` when not auto-priced or declined at pricing.
  - `priceFor(item, name) -> Promise<found|null>`
  - `mountResultCard(el, item, result, {onSaved})`

- [ ] **Step 1: Implement and wire the screens:**
  - **Scan, One toy:** a step indicator (1 Snap, 2 Find out, 3 Save) and the photo chips. **Next** is enabled after one photo. The big violet **Find out what it is** button shows the ~18¢ cost.
  - **Result card:** photo, name, details, the price range (via `previewRange`) or "No sold prices found yet". Buttons are **Yes, that's it** (mint) and **Not quite**; Not quite shows the alternate guesses and a type-a-name field. The card also has the his-collection switch, the "Add a story" field and, after save, **Scan the next toy** (white).
  - **Item page:** replace the two AI buttons with one **Find out what it is**, which mounts the same card inline.
- [ ] **Step 2: Headless check** with stubbed Dropbox and Anthropic, covering the full path plus Review Focus 1–3 and 5. Expected: the saved item JSON matches the rules and there are no page errors.
- [ ] **Step 3:** Commit `feat: three-step add-a-toy flow`.

### Task 3: Ship

- [ ] **Step 1:** Bump `sw.js` to `attic-v5` and add `js/ai/flow.js` and `js/ui/addflow.js` to `SHELL`.
- [ ] **Step 2:** Run `npm test` and `node --check` on all modules.
- [ ] **Step 3:** Fresh whole-branch review, then fix Important or Critical findings test-first.
- [ ] **Step 4:** Merge to `main`, push, and confirm the live `sw.js` shows `attic-v5`.
