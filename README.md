# Grandpa's Toy Shop (beta)

_Formerly Toys in the Attic. The web address and the Dropbox app folder keep the old name._

A private family app for cataloging, pricing and deciding what to do with an inherited collection of vintage toys and a few comics.

- **App:** https://stonetrailcreative.github.io/toys-in-the-attic/
- **Data:** stored in the family's own Dropbox (`Dropbox/Apps/<this app>/`), never in this repository. This repo holds only the program code.
- **Cost:** hosting and storage are $0. AI is optional and pay-as-you-go (see below).

## How it works

- Installable web app (PWA): open the address on a phone, then *Install app* / *Add to Home screen*.
- Sign in to Dropbox once per device (PKCE flow, no server, no secret).
- Each item is one JSON file in `/items/`, with photos in `/photos/<id>/`.
- Values come from sold prices the family logs (Check eBay sold → add 3–5 prices). Likely price = median of sold/auction prices from the last 12 months; range = 25th–75th percentile; asking prices are stored but never counted.

## Changing the name or brand

Edit `js/config.js` (name, tagline), `manifest.webmanifest` (install name) and the colors at the top of `css/app.css`.

## AI identify and price research

- **Buttons:** *Identify with AI* (about 3¢) and *Find sold prices with AI* (about 15¢) on an item's page, and *Identify with AI* on the Scan screen.
- **Key:** the family's Anthropic API key is pasted once in Settings and stored in Dropbox at `/settings/ai.json`, never in this repository. Any linked device can use it.
- **Shared spending ledger:** `/settings/ai-usage.json` holds the monthly total, cap, extra allowance and flags.
- **Cap:** monthly, $25 by default, changeable in Settings, resets on the 1st.
  - At the cap the app stops and asks *Go over it?* (+$5, +$10, +$25 or a custom amount). Saying no sends nothing.
  - A banner appears each time spending passes another $10 in a month.
- **What a call costs:** the real cost from Anthropic's usage numbers. A failed call that may have reached the service counts at the estimate, and a rejected key costs nothing.
- **Backstop:** keep prepaid Anthropic credits with auto-reload off.
- **Rates:** `js/ai/pricing.js` (Sonnet 5.5: $2 / $10 per million tokens; web search $10 per 1,000).
- **Tests:** `npm test` (Node 22+).
