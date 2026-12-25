# Learn: Terminology as picture cards — spec (L-570)

- Tier: Medium · Snapshot: 2f1bf994, 2026-12-26 · Extends [Learn (L-565)](hari-learn-plan.md)

## In plain words
Terminology is a column of cards you scroll, each with a drawing that shows the idea. On about ten cards you
drag a value and watch the drawing go wrong or right. About every ten cards one asks "Which one is right?":
one tap, no score, or scroll past it. Topic and mode are dropdowns, and Terminology no longer has modes.

## Decided
- Topic and mode are dropdowns on both. Design and Product keep Interactive and Read.
- Phone: one card per screen with snapping; a card taller than the screen can still be read to its end. Desktop: normal scrolling.
- The app draws the pictures from templates (`cards/`), so they follow light and dark, work offline and can move.
- A starter term joins the feed once it has a picture. The others stay in History, Saved and search. Terms made
  with Make more always join; the AI picks a template, and an unknown or broken one leaves a text-only card.
- Unseen cards come first in random order, then older ones under a small line. The feed remembers its place, and seen cards sync.
- Motion runs only for cards on screen. With reduced motion the drawings are still, and the quiz leaves out
  drawings that differ only by movement.
- Past answers, scores and saved items are kept. Opening an old Terminology answer goes to that term's card.

## Files
- Shared model: `src/features/learn/model/cards/`, `termFeed.ts`; copied to `mobile/src/features/learn/shared/`
  (`learnShared.test.ts` fails when a copy is out of date).
- Desktop: `TermFeed.tsx`, `TermPicture.tsx`, `SceneView.tsx`, `motion.ts` in `src/features/learn/ui/`.
- Phone: files with the same names, and `feedStops.ts` (where the scroll stops), in `mobile/src/features/learn/`.

## Manual checks
- Desktop: both dropdowns; scrolling; drag a slider; step dots; the quiz; Ask and Save; open an old Terminology
  answer from History; light and dark; reduced motion.
- Phone: snapping, a tall card read to its end, dragging a slider without opening the side menu, Ask with the
  keyboard open, the first card clear of the dropdowns, coming back to the same card.
