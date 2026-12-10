# Three-step "add a toy" flow for the whole family

Date: 2026-12-10 · Status: awaiting approval

## Intent

The kids are helping document the attic. Anyone should be able to fully add a toy, identified and priced, in the same 2–3 steps every time, without the adult. No one is locked out of anything.

## Decisions (from the family)

- No restrictions for the kids. Everyone uses the same flow.
- **Option A:** every scan identifies the toy *and* looks up sold prices automatically. That's about 18¢ a toy, so the $25 cap covers about 140 toys a month; past that, the existing go-over prompt appears.

## The flow (Scan tab, "One toy")

1. **Snap.** Camera opens. Chips show what to shoot: Front, Back, Stamp (optional). **Next** unlocks after the first photo.
2. **Find out what it is.** One button.
   - The app saves the photos as a draft, then runs AI identify.
   - If the best match is MODERATE confidence or better, it immediately runs AI sold-price research on that match.
   - Progress text: "Looking at your photos…", then "Checking what it sells for…".
   - If the best match is LOW or IDENTIFICATION NEEDED, no prices are looked up yet (no 15¢ spent). Step 3 asks them to pick a guess or type a name first.
3. **Check and save.** One card: photo, name, year and maker, the price range and how many sold prices it's based on.
   - **Yes, that's it:** saves the item. Sold and auction prices rated exact or close are kept automatically; asking prices are kept as reference only.
   - **Not quite:** shows the other guesses plus "Type the name". Choosing one runs price research for it (~15¢), then returns to this card.
   - A small "Add a story" link and the "From his collection" switch (on by default) sit under the card.
   - After saving: a big **Scan the next toy** button.

## Elsewhere

- **Group mode** still makes drafts. Opening a draft shows the same **Find out what it is** button and step 3 card.
- **Item page:** the two AI buttons become one **Find out what it is** button with the same behavior. The detailed price list, review and edit stay there for adults.
- **Cap and $10 flags:** unchanged. Each AI step goes through the existing gate, so one scan can show the cap sheet at either step.

## Non-goals

Helper mode or locks, points and badges (later), eBay asking-price feed, screenshot reader.

## Anti-goals

- A kid has to make a choice they don't understand, such as ticking price rows.
- Money is spent on pricing a toy nobody is sure about.
- Anything is saved that the person didn't confirm with "Yes, that's it" (drafts aside).
