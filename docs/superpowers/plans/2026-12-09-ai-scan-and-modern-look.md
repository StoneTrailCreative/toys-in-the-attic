# AI Scanning, Spend Cap and Modern Look: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add AI identification and AI sold-price research to the Toys in the Attic PWA. Spending runs through a shared monthly cap that hard-stops, asks before going over, and flags every $10. The UI is restyled in the chosen "Modern look v3".

**Architecture:** The static PWA (vanilla ES modules, no build step) calls the Anthropic Messages API directly from the browser, using a key stored in the family Dropbox app folder. The pure logic for pricing, budget, request building and parsing lives in small modules, unit-tested with Node's built-in test runner. Thin glue modules handle Dropbox I/O and fetch calls. The UI stays in `js/app.js`, plus a new `js/ui/` folder for AI sheets.

**Tech Stack:** Vanilla JS ES modules, Dropbox HTTP API (existing `js/dropbox.js`), Anthropic Messages API (`claude-sonnet-5-5`, `web_search` server tool), `node --test` (Node 22), GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-12-09-ai-scan-and-game-look-design.md`

## Global Constraints

- **No server, no build step.** Files are served as-is from GitHub Pages; browser modules use relative imports with a `.js` extension.
- **The API key never goes in the repo.** It lives only in Dropbox at `/settings/ai.json`.
- **Rates, in one place (`js/ai/pricing.js`):** Sonnet 5.5 is $2 per million input tokens and $10 per million output tokens; web search is $10 per 1,000 searches ($0.01 each).
- **Pre-call estimates:** identify $0.05, research $0.25.
- **Cap:** monthly, default $25, resets on the 1st (local time).
  - Hard stop at `cap + extra`.
  - Go-over choices: +$5, +$10, +$25, or a custom amount.
  - Flag once per $10 boundary crossed in a month.
- **Nothing AI-produced is saved without the user confirming it.** Asking prices are stored as `type:'asking'` and never counted (existing `valuation()` already ignores them).
- **Look:**
  - Navy #0B0E1A background, cards #131A2E with 1.5px rgba(255,255,255,0.10) borders.
  - Poppins 700 headlines, DM Sans body.
  - Colors: violet #8B7CFF (AI), white #FFFFFF with dark text (Scan and primary go-ahead), mint #3DDC97, pink #FF5FA2, sky #4CC9F0, amber #FFB347.
  - Phosphor duotone icons in see-through tiles.
- **Copy:** no exclamation points in UI text, every AI button shows its cost (`~3¢`, `~15¢`), and "his collection" is the name of the legacy flag.

## Review Focus

1. **Missing or wrong API key (401/403):** show "Check your AI key in Settings", record no charge, and leave the budget unchanged.
2. **A network failure or bad response after the request was sent:** record the *estimate* as spent (we can't know the real cost) and show an error. The user must never be able to make repeated "free" calls.
3. **Text that isn't valid JSON from the model:** extract the first `{…}` block; if that fails, show "Couldn't read the AI's answer" while still recording the real cost from `usage`.
4. **A new month starting during use:** the first call after the 1st resets `spent`, `extra` and `flagged` before the cap check.
5. **Declining the go-over prompt:** no request is sent and nothing is recorded.

---

### Task 1: Test harness and cost calculation

**Files:**
- Create: `package.json`, `js/ai/pricing.js`, `tests/pricing.test.js`

**Interfaces:**
- Produces:
  - `RATES = { model:'claude-sonnet-5-5', inPerM:2, outPerM:10, perSearch:0.01 }`
  - `ESTIMATE = { identify:0.05, research:0.25 }`
  - `costFromUsage(usage) -> number` (dollars, unrounded; `usage` is the Messages API `usage` object)
  - `formatCents(dollars) -> string` (`'~3¢'` style for under $1, `'$1.20'` otherwise)

- [ ] **Step 1:** Create `package.json`: `{"type":"module","private":true,"scripts":{"test":"node --test tests/"}}`.
- [ ] **Step 2: Write failing tests** in `tests/pricing.test.js`:
  - `costFromUsage({input_tokens:8500, output_tokens:1500})` ≈ 0.032 (within 1e-9)
  - `costFromUsage({input_tokens:30000, output_tokens:2000, server_tool_use:{web_search_requests:5}})` ≈ 0.13
  - `costFromUsage({})` === 0
  - `formatCents(0.032)` === `'~3¢'`
  - `formatCents(0.25)` === `'~25¢'`
  - `formatCents(1.2)` === `'$1.20'`
- [ ] **Step 3:** Run `npm test`. Expected: FAIL (module not found).
- [ ] **Step 4:** Implement the four exports in `js/ai/pricing.js`.
- [ ] **Step 5:** Run `npm test`. Expected: all pass.
- [ ] **Step 6:** Commit with `feat: AI cost calculation`.

### Task 2: Budget rules (pure)

**Files:**
- Create: `js/ai/budget.js`, `tests/budget.test.js`

**Interfaces:**
- Consumes: nothing.
- Produces (all pure; ledgers are plain objects `{month:'YYYY-MM', spent, cap, extra, flagged:number[]}`):
  - `monthKey(date) -> 'YYYY-MM'` (local time)
  - `rollMonth(ledger, now) -> ledger`: a new month keeps `cap` and zeroes `spent`, `extra` and `flagged`.
  - `checkBudget(ledger, estimate) -> {ok:boolean, remaining:number}`. `ok` is true when `spent + estimate <= cap + extra`.
  - `allowExtra(ledger, amount) -> ledger` (adds to `extra`)
  - `recordCharge(ledger, cost) -> {ledger, newFlags:number[]}`. `newFlags` lists each multiple of 10 newly crossed, ascending, and excludes any already in `flagged`.
  - `DEFAULT_LEDGER(now) -> ledger` with `cap:25`.

- [ ] **Step 1: Write failing tests:**
  - `rollMonth({month:'2026-11', spent:9, cap:25, extra:5, flagged:[]}, new Date(2026,11,2))` deep-equals `{month:'2026-12', spent:0, cap:25, extra:0, flagged:[]}`
  - `checkBudget({spent:24.9, cap:25, extra:0}, 0.25).ok === false`
  - `checkBudget({spent:24.9, cap:25, extra:10}, 0.25).ok === true`
  - `recordCharge({spent:9.9, flagged:[], cap:25, extra:0}, 0.2)` gives `newFlags` `[10]` and `spent` ≈ 10.1
  - `recordCharge({spent:19.95, flagged:[10]}, 0.1).newFlags` deep-equals `[20]`
  - `recordCharge({spent:9, flagged:[10]}, 2).newFlags` deep-equals `[]`
  - A jump from 9 to 21 returns `[10,20]`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement the exports in `js/ai/budget.js`. Round `spent` to 6 decimals to avoid float drift.
- [ ] **Step 4:** Run `npm test`. Expected: all pass.
- [ ] **Step 5:** Commit with `feat: monthly AI budget rules`.

### Task 3: AI settings and ledger in Dropbox, plus the Settings section

**Files:**
- Create: `js/ai/settings.js`
- Modify: `js/app.js` (`screenSettings`), `js/store.js` (none; reuse `dbx.upload` and `dbx.download`)

**Interfaces:**
- Consumes: `dbx.upload(path, blob)`, `dbx.download(path)`, and `DEFAULT_LEDGER`, `rollMonth` from Task 2.
- Produces:
  - `loadAiSettings() -> {key:string|null}` from `/settings/ai.json`. A missing file returns `{key:null}`.
  - `saveAiSettings({key})`
  - `loadLedger(now) -> ledger` from `/settings/ai-usage.json`. A missing file gives `DEFAULT_LEDGER`. Always passed through `rollMonth`.
  - `saveLedger(ledger)`

- [ ] **Step 1:** Implement the four functions. A 409 "not_found" from Dropbox's download is treated as missing. Wrap `dbx.download` errors carrying `status === 409`, and add `status` to `download`'s thrown error in `js/dropbox.js`.
- [ ] **Step 2:** In Settings, add an **AI** card containing:
  - A masked key field (shows `sk-ant-…` plus the last 4 characters) with Save.
  - A monthly cap number input (whole dollars, minimum 1), saved into the ledger's `cap`.
  - A bar showing `spent / (cap + extra)` this month, with text like "$10.03 of $25 used · resets Dec 31".
- [ ] **Step 3: Manual check on the deployed site:**
  - Save a dummy key; `/settings/ai.json` appears in Dropbox.
  - Change the cap to 30; the bar shows $0.00 of $30.
- [ ] **Step 4:** Commit with `feat: AI key and cap settings stored in Dropbox`.

### Task 4: Claude client, budget gate and identify

**Files:**
- Create: `js/ai/claude.js`, `js/ai/identify.js`, `js/ui/sheets.js`, `tests/identify.test.js`
- Modify: `js/app.js` (item page and scan page buttons)

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:
  - `extractJson(text) -> object|null`: the first balanced `{…}`, parsed.
  - `buildIdentifyRequest(images:[{mediaType, base64}], hint:string) -> body`: `model` is `RATES.model`, `max_tokens` is 1500, the system prompt asks for JSON `{candidates:[{name, maker, year, line, variant, confidence:'VERY HIGH'|'HIGH'|'MODERATE'|'LOW'|'IDENTIFICATION NEEDED', clues:string, reproductionRisk:'none seen'|'possible'|'likely'}]}` with at most 3 candidates and "never guess a year or maker you can't see evidence for".
  - `parseIdentify(responseJson) -> {candidates:[…]}` (at most 3; an unknown confidence becomes `'IDENTIFICATION NEEDED'`)
  - `callClaude(key, body) -> responseJson`: a POST to `https://api.anthropic.com/v1/messages` with headers `x-api-key`, `anthropic-version: 2023-06-01`, `content-type`, `anthropic-dangerous-direct-browser-access: true`. It throws `Error` with `.status`.
  - `guardedAiCall(kind:'identify'|'research', label:string, run:()=>Promise<responseJson>) -> responseJson|null`. It loads the ledger and checks the budget; if over, it shows the cap sheet and returns `null` on decline. It then runs the request, records the cost (`costFromUsage`, or `ESTIMATE[kind]` if the call threw after sending, except on 401/403 where nothing is recorded), saves the ledger and shows flags.
  - `showCapSheet({spent, cap, extra, costLabel, itemName}) -> Promise<number|null>` (the extra dollars chosen, or null)
  - `showFlag(amount, ledger)`: the bottom banner "AI spend passed $X this month. $Y of your $Z cap used."

- [ ] **Step 1: Write failing tests** in `tests/identify.test.js`:
  - `extractJson('Here you go: {"a":1} thanks')` deep-equals `{a:1}`
  - `extractJson('no json')` === null
  - `parseIdentify({content:[{type:'text', text:'{"candidates":[{"name":"Robot","confidence":"SORT OF"}]}'}]}).candidates[0].confidence` === `'IDENTIFICATION NEEDED'`
  - `buildIdentifyRequest([{mediaType:'image/jpeg', base64:'AAA'}], '').messages[0].content[0].type` === `'image'`
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement `js/ai/claude.js` (`extractJson`, `callClaude`) and `js/ai/identify.js` (`buildIdentifyRequest`, `parseIdentify`).
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Implement `js/ui/sheets.js`: `guardedAiCall`, `showCapSheet` (bottom sheet with 4 choices, then "Go over by $X" or "Not now, stay at $N"; Other opens a number field) and `showFlag`.
- [ ] **Step 6: App wiring:**
  - **Item page:** add **Identify with AI ~3¢** (violet). It sends up to 4 of the item's photos, fetched from Dropbox temp links and base64-encoded at most 1200px on the long edge. The result is shown as candidate cards (best match large, others as rows).
  - **That's it:** fills name, maker, year and variant into the item and saves. Edit opens the existing edit form.
  - **Scan page:** after photos are captured, an **Identify with AI** button saves the item as a draft, runs identify and opens the item page.
- [ ] **Step 7: Manual check with a real key on the deployed site:**
  - Identify one toy; the ledger's spent rises by about $0.03.
  - Set the cap to $1 with spent at $0.99; the next identify shows the cap sheet.
  - Choosing "Not now" sends no request and leaves spent unchanged.
- [ ] **Step 8:** Commit with `feat: AI identify with budget gate`.

### Task 5: AI sold-price research

**Files:**
- Create: `js/ai/research.js`, `tests/research.test.js`
- Modify: `js/app.js` (item page)

**Interfaces:**
- Consumes: `callClaude`, `extractJson`, `guardedAiCall`.
- Produces:
  - `buildResearchRequest(item) -> body`: `tools:[{type:<current web search tool version from the Anthropic docs at build time>, name:'web_search', max_uses:5}]`, `max_tokens` 2500. The prompt describes the item (name, maker, year, variant, condition, loose or boxed from the notes) and asks for JSON `{comps:[{price:number, currency:'USD', date:'YYYY-MM-DD'|null, type:'sold'|'auction'|'asking', title, url, match:'exact'|'close'|'different', note}], summary}`. It requires a source URL for every comp and allows no invented prices, and says to label asking prices as `asking`.
  - `parseComps(responseJson) -> {comps, summary}`: drops comps missing `url` or with a non-positive `price`, and keeps at most 12.

- [ ] **Step 1: Write failing tests:**
  - `parseComps` of text `{"comps":[{"price":80,"type":"sold","url":"https://x","date":"2026-11-01"},{"price":0,"type":"sold","url":"https://y"},{"price":50,"type":"asking"}],"summary":"s"}` returns exactly 1 comp, with price 80.
  - `buildResearchRequest({name:'Tin robot'}).tools[0].name` === `'web_search'`
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement `js/ai/research.js`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5: Item page.** Add **Find sold prices with AI ~15¢** (violet), shown once the item has a name. The result is a review list:
  - Each comp row has a checkbox: sold and auction exact or close matches are checked by default; asking prices and different items are unchecked.
  - Each row shows price, type, date, a match chip and the source link.
  - **Save checked prices** appends them to `item.comps` with `source:'ai'` and `url`.
- [ ] **Step 6: Manual check:**
  - Research one toy; only checked comps are saved.
  - The valuation updates, and asking prices never affect Likely.
- [ ] **Step 7:** Commit with `feat: AI sold-price research with review`.

### Task 6: Modern look v3 across the app

**Files:**
- Modify: `css/app.css` (tokens and components), `index.html` (fonts: Poppins 600/700, DM Sans 500/600/700), `js/app.js` (markup classes, icons, Home budget chip, accent roles)
- Create: `js/ui/icons.js` (inline Phosphor duotone paths; regenerate from `@phosphor-icons/core` 2.1.1 for: house, vault, scan, trend-up, tag, magnifying-glass, robot, sparkle, package, images, x, caret-left, check-circle, coins, warning-circle, gear)

**Interfaces:**
- Produces: `icon(name, size=24, color='currentColor') -> svgString` and `tile(name, accent:'violet'|'mint'|'pink'|'sky'|'amber') -> html`.

- [ ] **Step 1: CSS tokens and components.** Replace the CSS tokens with the Global Constraints colors and fonts, and restyle cards, chips, buttons, tabs, forms, the toast and the action bar to match the mockups:
  - The Scan button is a white rounded square with a dark icon.
  - Primary buttons are white with dark text; AI buttons are violet with a cost pill.
- [ ] **Step 2: Screens.**
  - **Home:** budget chip "AI $X / $Y" linking to Settings, an "Up next" list with tiles, and "New finds".
  - **Vault:** rarity-tinted card art with a badge; the "HIS" pink tag replaces the "TA" stamp.
  - **Every screen:** one radial glow plus a dot grid on the body.
- [ ] **Step 3: Manual check.** Compare each screen at 390px wide with the canvas page "Modern look v3":
  - Tap targets are at least 44px.
  - Text contrast passes on cards: muted text #8C93B0 on #131A2E is about 5.6:1.
- [ ] **Step 4:** Commit with `feat: modern look v3`.

### Task 7: Ship and verify

**Files:**
- Modify: `sw.js` (bump `VERSION` to `attic-v4` and add the new module paths to `SHELL`), `README.md` (AI setup, cap behavior, where the key lives)

- [ ] **Step 1:** Run `npm test`. Expected: all pass.
- [ ] **Step 2:** Run `node --check` on every changed `.js` file (copy each to `.mjs` first). Expected: no errors.
- [ ] **Step 3:** Push to `main` and wait about 60 seconds for Pages.
- [ ] **Step 4:** In the built-in browser, the app loads with no console errors.
- [ ] **Step 5:** With the family's key: one identify and one research on a real toy. Confirm the ledger and the flags.
- [ ] **Step 6:** Commit any fixes and push.
