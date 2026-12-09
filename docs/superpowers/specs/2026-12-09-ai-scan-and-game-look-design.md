# AI scanning with a spending cap, and a new "modern toy / video game" look

Date: 2026-12-09 · Status: draft, awaiting approval

## Intent

The beta works but takes manual effort: Google Lens to identify, typing in sold prices by hand. The family wants the AI to do that work again: identify a toy from photos and research what it actually sells for. They want spending visible and capped. Separately, the dark "after-hours toy shop" look should become something that feels like a modern toy or a video game, so the app is fun to open.

## Goals

1. **AI Identify:** from the item's photos, return up to 3 candidates. Each has a name, maker, year or era, line, variant, a confidence level (VERY HIGH / HIGH / MODERATE / LOW / IDENTIFICATION NEEDED), distinguishing features and a reproduction flag. The user confirms or edits; nothing is saved unconfirmed.
2. **AI Price research:** search the web for sold and auction results matching the confirmed item. Return comparables, each with price, date, type (sold / auction / asking), source URL and a match note. The user can untick any before they're saved. Saved comps feed the existing valuation math (asking prices are never counted).
3. **Spending control:**
   - Monthly cap, default **$25**, editable in Settings.
   - **Hard stop** at the cap. The app then asks *"You've hit your $25 cap. Go over it?"* with an amount to allow (+$5 / +$10 / +$25 / custom). The extra lasts until the month resets.
   - **Flag every $10** of spend in a month ($10, $20, $30…), shown once per threshold.
   - One shared spending total across all family devices.
4. **New look** across every screen, chosen from mockups before any code changes.

## Non-goals (this round)

Forecasts, the Market terminal, auto-listing to marketplaces, a server of our own, condition grading by AI.

## Anti-goals (failure even if it "works")

- Spending the family didn't see coming, or a cap that silently doesn't hold.
- Invented prices or comps, or asking prices shown as sold.
- An AI identification saved without the user confirming it.
- A look that's childish or cluttered, or that buries the Scan button.

## Constraints

- Static PWA on GitHub Pages (public repo, code only). Data in the family Dropbox app folder. No server.
- Anthropic API called directly from the browser (with the `anthropic-dangerous-direct-browser-access: true` header).
- Prices used for tracking ([Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing), Dec 2026): Sonnet 5.5 $2 in / $10 out per million tokens; web search $10 per 1,000 searches. Stored in one config table so they're easy to update.
- Expected cost: about $0.03 to identify, $0.10–0.15 to research.

## Approaches considered (where the API key lives)

| Option | Trade-off | Decision |
| --- | --- | --- |
| 1. Key in the Dropbox app folder (`/settings/ai.json`) | No new accounts; one shared spend total; any linked device can technically read the key | **Picked by the user**: private family app, least setup |
| 2. Free Cloudflare Worker relay holding the key | Key never on phones, cap enforced server-side; another account and more moving parts | Not chosen |
| 3. Key typed on each device | Key never in Dropbox; every person must paste it, and per-device totals break a shared cap | Not chosen |

Backstop beyond the app: prepaid Anthropic credits with auto-reload off.

## Design

**Flow.** On an item: *Identify with AI*, then candidate cards, then confirm (fills name, maker, year and so on). Then *Find sold prices with AI*, then a comps list with checkboxes, then save. The Google Lens and manual paths stay as free fallbacks.

**Spend ledger** (`/settings/ai-usage.json` in Dropbox): `{ month: "2026-12", spent, cap, extra, flagged: [10, 20] }`. Each call works like this:

1. Read the ledger. If the month changed, reset `spent`, `extra` and `flagged`.
2. If `spent + estimate > cap + extra`, show the go-over prompt. A yes raises `extra`; a no cancels. Estimates: identify $0.05, research $0.25.
3. Make the call, compute the real cost from the response's `usage` (tokens plus `server_tool_use.web_search_requests`), add it to `spent`, and save.
4. For each new $10 boundary crossed, show the flag once and record it in `flagged`.

Races between two devices at the same moment can undercount by a few cents. That's acceptable.

**Settings → AI:** paste the key (stored in Dropbox, shown masked), the monthly cap, a spend-this-month bar, and the per-scan cost estimates.

**Model:** Sonnet 5.5 for both identify and research. A model name is one config value.

## The look

Chosen 2026-12-09 (canvas page "Modern look v3"): **the ThroughPoint style with fun accent colors.** The family said "this is better for now."

- **Base:** a deep navy-black background (#0B0E1A), one soft radial glow at the top tinted per screen, a faint dot grid, and a vignette feel.
- **Cards:** website-style cards (#131A2E, 1.5px hairline borders at 10% white, radius 18 to 28, deep shadows).
- **Type:** Poppins 700 for headlines and prices, DM Sans 500 to 700 for body, small uppercase tracked section labels.
- **Icons:** Phosphor duotone, set in see-through tiles (accent at 20% fill with a 2px border at 75%) with white icons. No solid saturated icon blocks.
- **Accent roles:**
  - Violet #8B7CFF: AI, the budget chip, level and progress
  - Sunny yellow #FFD447: Scan, the camera and primary go-ahead (alternatives under review: coral #FF7A59, lime #B6F35A, cyan #22D3EE)
  - Mint #3DDC97: money up and confirmations
  - Pink #FF5FA2: his collection
  - Sky #4CC9F0: research and uncommon items
  - Amber #FFB347: problems, "needs price" and the cap warning
- **Rarity:** Common (white), Uncommon (sky), Rare (violet), Grail (yellow), shown as tinted card art plus a small badge.
- **AI cost visibility:** a cost pill on every AI button, the Home budget chip, a banner at each $10, and a bottom-sheet prompt at the cap with +$5 / +$10 / +$25 / Other.

## Left to the builder

Prompt wording, JSON schema details, error and retry handling, exact layout, and animation timing.
