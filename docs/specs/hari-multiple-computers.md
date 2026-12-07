# Review — Hari: pair with several computers, switch between them (L-480)

Branch `nakul/windows-support-upstream-0.16.0`, base `ce926043`. Created 2026-12-06 19:46 IST.

## Idea
- Goal: a PC at home and a laptop on the road, one phone. Today Hari holds one pairing, so
  using the laptop meant unpairing the PC (and its Share history, choices and place memory).
- User story: As someone with two computers, I want Hari to stay paired with both and let me
  pick the one I'm working on, so I can move to the laptop for a few days and back without
  pairing again.

## Design
- Hari works with **one computer at a time** (the active pairing). Not a merged view: projects,
  sessions and Share differ per computer, and the desktop protocol is per pairing.
- The active pairing stays in `monocode.mobile.pairing` (unchanged), so the Android share
  sheet's background send (`shareHeadless.ts`) and every per-fingerprint store keep working:
  shares go to the computer in use.
- New `monocode.mobile.computers`: every paired `Desktop` (name, fingerprint, addresses,
  deviceId). No secrets: the phone's identity stays in SecureStore, shared by all computers
  (each computer enrolled the same certificate).
- Already per computer (by fingerprint): saved workspace, selection, place memory, Share
  outbox and link cursor. `WorkspaceProvider` is keyed by `deviceId`, so a switch remounts it.
- Upgrade: a phone paired before L-480 gets its one computer as the first in the list.

## Acceptance criteria
- Pairing from Settings → Computers adds a computer and makes it active; the old one stays.
- Picking another computer shows its saved workspace at once, then refreshes from it.
- Removing a computer tells it (`device.leave`, not awaited) and forgets its saved workspace and
  place memory; removing the active one moves to the next, or to the pairing screen if none.
- Pairing the same computer again updates its entry, never a duplicate.
- Settings → Disconnect desktop and the picker's "Connect another desktop" keep working
  (the latter now opens Computers instead of unpairing).

## States
Computers list: one / several; active reachable / not reachable; switching (spinner, rows
disabled); pairing in flight; pairing failed (error under the list); camera refused.

## Out of scope
- A merged view of several computers at once.
- Background polling or local alerts from computers not in use (Android shows alerts only for
  the active one). iOS push from an inactive computer still arrives; tapping it opens Hari on
  the active computer (follow-up: carry the fingerprint in push data and switch first).
- Desktop changes: none needed.

## Files
`mobile/src/features/connection/computers.ts` (new, pure), `ConnectionProvider.tsx`
(`computers`, `switchTo`, `forget`, `pair` returns success), `PairingScanner.tsx` (new, from
`ConnectScreen.tsx`), `app/settings/computers.tsx` (new), `app/settings/_layout.tsx`,
`app/settings/index.tsx` (desktop card opens Computers), `WorkspacePicker.tsx`.
Tests: `tests/computers.test.ts`.

## Checklist (phone, manual)
- [ ] Upgrade with an existing pairing: Settings → Computers lists it as In use.
- [ ] Add a second computer by QR and by link; Hari opens its home with its projects.
- [ ] Switch back: the first computer's workspace shows at once, Share history is its own.
- [ ] Share from another app while the laptop is in use: it lands on the laptop.
- [ ] Remove the inactive one; remove the active one (moves to the other); remove the last.
