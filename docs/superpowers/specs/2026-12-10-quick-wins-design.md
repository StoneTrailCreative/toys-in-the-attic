# Quick wins: Vault sorting, share a listing, dashboard

Release 1 of 3 agreed on 2026-12-10 (then batch cataloging, then smarter pricing). No AI cost.

## Why
The family is adding toys fast. They need to find the valuable or oldest ones, send a toy to a buyer or
relative without retyping, and see the whole collection's numbers at a glance.

## Goals
1. **Vault sorting.** A Sort control beside the filters: Value high to low (default), Value low to high,
   Oldest first, Newest first (by year), Recently added, Name A to Z. Works with every filter and search.
   Kept in the URL (`&s=`) so Back keeps it.
   - Year is free text ("1960s", "c. 1978"): sort on the first four-digit year; no year sorts last.
   - Items with no sold prices sort after priced ones in both value orders. Sold items sort by sale price.
2. **Share a listing.** On a toy's page, a Share button opens a small sheet:
   asking price (prefilled with the suggested list price when there is one, editable, can be blank),
   then Share. Uses the phone's own share menu (Messages, email, Facebook…) with the first photo
   and text: name, year, maker, condition, notes, asking price, "From a family collection".
   Internal pricing notes are never included. Where the share menu can't send files (e.g. Mac Firefox),
   share text only; where there's no share menu at all, copy the text and say so.
   The existing "Copy listing" button stays.
3. **Dashboard.** The empty Market tab becomes **Stats**: a grid of number tiles.
   - Vault value (sold prices only, same as Home)
   - Toys owned, and how many from his collection
   - Need a price; Drafts / need review
   - Sold count and money received; realized profit
   - AI spent this month of the cap
   - Top 3 most valuable (tap to open)
   - Value by decade (bar list, from the parsed year)
   Each tile links to the matching Vault filter/sort where one exists.
   (The "Estimates" tile arrives with release 3, where estimates are created.)

4. **Multiples.** Each toy gets a "How many" field (default 1); Vault value counts the likely price that many
   times. A **Multiples** Vault filter and a Stats tile show toys with How many over 1, plus separate owned
   entries sharing the same name (case and spacing ignored), e.g. the same toy scanned twice.
5. **Rename** to **Grandpa's Toy Shop** (short name "Toy Shop") in the app, title, manifest, README and shared
   listings. The web address and the Dropbox folder keep their old names so sign-in and data keep working.

6. **Progress bar** (added by the user mid-build): wherever the AI works (scan step 2, a toy's page, the result
   card's price lookup and save), a bar fills in stages: Saving your photos, Looking at your photos, Checking what it
   sells for, then jumps to full. Hidden until work starts. Release 2's batch run will show N of M on the same bar.

Approved by the user 2026-12-10 ("Plan looks good"), with 4 and 5 added in the same exchange.

## Non-goals
Posting to eBay/Marketplace directly; price charts over time (release 3); any AI calls.

## Anti-goals
Estimates or asking prices ever counted in Vault value. Kids seeing a confusing choice: sort is one control,
share is one sheet with one button.

## Approaches
- Dashboard on Home vs. its own tab: chose the Market tab, which is empty today, so Home stays simple.
- Share: Web Share API with the photo vs. a mailto/sms link: chose the share menu (one button covers text,
  email and apps; works on the Samsung in Chrome), with fallbacks above.

## Left to the builder
Tile styling within the v3 look; the bar style for value by decade.
