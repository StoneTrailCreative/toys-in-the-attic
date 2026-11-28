# Toys in the Attic (beta)

A private family app for cataloging, pricing and deciding what to do with an inherited collection of vintage toys and a few comics.

- **App:** https://stonetrailcreative.github.io/toys-in-the-attic/
- **Data:** stored in the family's own Dropbox (`Dropbox/Apps/<this app>/`), never in this repository. This repo holds only the program code.
- **Cost:** $0. No paid AI or price services in the beta.

## How it works

- Installable web app (PWA): open the address on a phone, then *Install app* / *Add to Home screen*.
- Sign in to Dropbox once per device (PKCE flow, no server, no secret).
- Each item is one JSON file in `/items/`, with photos in `/photos/<id>/`.
- Values come from sold prices the family logs (Check eBay sold → add 3–5 prices). Likely price = median of sold/auction prices from the last 12 months; range = 25th–75th percentile; asking prices are stored but never counted.

## Changing the name or brand

Edit `js/config.js` (name, tagline), `manifest.webmanifest` (install name) and the colors at the top of `css/app.css`.
