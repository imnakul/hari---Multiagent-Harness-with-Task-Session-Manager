# Learn: Terminology as picture cards — spec (L-570, L-571)

- Tier: Medium · Snapshot: 2f1bf994, 2026-12-26 · Extends [Learn (L-565)](hari-learn-plan.md)

## In plain words
Terminology shows one card at a time, each with a drawing that shows the idea; swipe for the next. On ten cards you
drag a value and watch the drawing go wrong or right. About every ten cards one asks "Which one is right?":
one tap, no score, or go past it. A card can be marked as read and then stays out until "Include read" is on.
Topic and mode are dropdowns, and Terminology no longer has modes.

## Decided
- Topic and mode are dropdowns on the desktop. On the phone the tabs and the topic share one row at one height,
  and Interactive or Read is a switch under them. Design and Product keep Interactive and Read.
- One card at a time (L-571, replaces the scrolling feed). Phone: swipe sideways, or the buttons under the card; a tall
  card scrolls. Desktop: two buttons above the card, or the left and right arrow keys.
- The app draws the pictures from templates (`cards/`), so they follow light and dark, work offline and can move.
- A starter term joins the feed once it has a picture. The others stay in History, Saved and search. Terms made
  with Make more always join; the AI picks a template, and an unknown or broken one leaves a text-only card.
- Order: never seen (random), then seen (longest ago first), then read ones if "Include read" is on, then an end card.
  A card marked as read stays in place until the list is made again. One opened from History or Saved shows even when read.
- A read card has an outline instead of a fill, a quieter title and a "Read" tick, so colour is not the only sign.
- Facts (`cards/facts.ts`) are labelled Research, Standard, Guideline or Common practice. All but Common practice need a
  link; a test checks this. Charts with invented numbers say "Example numbers".
- The feed remembers its place, and seen cards sync.
- Motion runs only for cards on screen. With reduced motion the drawings are still, and the quiz leaves out
  drawings that differ only by movement.
- Past answers, scores and saved items are kept. Opening an old Terminology answer goes to that term's card.

## Files
- Shared model: `src/features/learn/model/cards/`, `termFeed.ts`; copied to `mobile/src/features/learn/shared/`
  (`sharedCopies.test.ts` fails when a copy is out of date).
- Desktop: `TermFeed.tsx`, `TermPicture.tsx`, `SceneView.tsx`, `motion.ts` in `src/features/learn/ui/`.
- Phone: files with the same names, and `poseAt.ts` (a moving part's place, safe on the UI thread), in `mobile/src/features/learn/`.

## Manual checks
- Desktop: both dropdowns; the buttons and arrow keys; Mark as read and Include read; a fact's link; drag a slider; step dots; the quiz; Ask and Save; open an old Terminology
  answer from History; light and dark; reduced motion.
- Phone: swiping, a tall card read to its end, dragging a slider without opening the side menu, Ask with the
  keyboard open, the first card clear of the dropdowns, coming back to the same card.
