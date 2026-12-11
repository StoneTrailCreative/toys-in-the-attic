# Batch cataloging: snap a pile now, identify them all later

Release 2 of 3 (after quick wins, before smarter pricing). User asked for it 2026-12-10; chose "Both" capture styles.

## Why
The collection is big. The family (kids included) wants to photograph a pile quickly in one sitting, then let
the AI do the identifying and pricing in one run, and only look at the toys it wasn't sure about.

## Goals
1. **Scan tab** gets **One toy** | **Batch**. Batch replaces today's Group mode and offers two ways, each a big card:
   - **One at a time (best):** snap 1–3 photos of a toy, tap **Next toy**, repeat; a counter shows "Toy 4".
     **Done** finishes. Each toy's photos upload while the next is being shot; each becomes its own draft.
     Nothing is lost if the app closes: every toy saved so far stays as a draft.
   - **Table photo (fastest):** one photo of several toys spread out. The AI finds every toy in it (one call,
     about 8¢) and makes a draft per toy with its best guesses, sharing that photo and a short "where in the
     photo" note ("top left, red tin robot"). No more typing a count.
2. **Identify all.** A button on Home (Today's moves), the Vault's Drafts filter and the end of a batch:
   "Identify all 12 · about $2.16". It shows the estimate first and asks to start.
   - Runs one toy at a time with the progress bar showing "Toy 3 of 12" plus the stage, and a **Stop** button.
   - One-at-a-time drafts: identify, then price when the AI is fairly sure (MODERATE or better, same rule as the
     three-step flow). Table-photo drafts are already identified: price only.
   - Sure → saved as an owned toy with name, maker, year and sold prices (same rules as "Yes, that's it").
   - Not sure, unreadable, or an error on that toy → saved with its best guess as the name and a **?** marker,
     keeping all its guesses; the run continues. Offline → the run stops; what's done stays done.
   - The monthly budget guard runs on every call. Declining at the cap stops the run; the rest stay drafts.
   - Keeps the screen awake while running (where the phone allows). If the app is closed mid-run, tapping
     Identify all again carries on with what's left.
3. **Needs review.** Toys with a **?** show a ? badge on their Vault card, a **Needs review** filter chip,
   a Home move and a Stats tile. Opening one shows the same result card as the three-step flow, filled from
   the saved guesses (no new AI cost): **Yes, that's it** / **Not quite** / type a name. Confirming clears the ?.

## Non-goals
Running while the app is closed (browsers stop scripts in the background); cropping each toy out of a table photo;
changing the one-toy flow.

## Anti-goals
Spending money without the estimate being shown first. A kid facing more than one obvious button per step.
Losing photos if the run or the app stops halfway.

## Approaches
- One at a time vs. table photo vs. both: user chose both. One at a time is labelled "best".
- Run in parallel vs. one by one: one by one, so the budget cap is checked before each call and Stop is instant.
- Table photo split: AI returns a list of toys with a position note and up to 3 guesses each (new request type),
  vs. cropping images: position note only (cropping is unreliable on a phone).

## Data
Draft fields added: `batch` (id), `spot` (position note, table photo only), `aiId` already exists.
Review: `review: { reason: 'unsure'|'unreadable'|'error', cands: [...] }`; cleared on confirm.
Existing Group-mode drafts (shared photo, "Draft N of M", no guesses) are skipped by Identify all and keep working as today.

## Left to the builder
Exact copy on cards; table-photo request wording; estimate shown as rounded dollars.
