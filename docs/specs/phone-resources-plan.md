# Review — Resources on the phone, and files over 25 MB online (L-579)

- Branch: `feature/happy-euler-dpqbyg` · Base commit: bef43128 · Created: 2026-12-27 IST
- Tier: Large · Status: Review (built and tested in code; needs a deploy, a phone build and a try-out)

## Idea

The Resources library in Hari's More menu, as a list with previews. Files over 25 MB go online
too. Decisions: [DECISIONS.md](../DECISIONS.md), 2026-12-27.

## Research

- Convex, checked 2026-12-27: an HTTP action's answer may be 100 MiB, an upload must finish in two
  minutes, and the Free plan has 1 GB of file storage and 1 GB of file bandwidth a month
  ([limits](https://docs.convex.dev/production/state/limits),
  [uploads](https://docs.convex.dev/file-storage/upload-files)). Referrals add to that
  ([referral](https://www.convex.dev/referral)); the project's own numbers are in its dashboard.
- One request for a large video would hold it in memory and start over after a drop. Parts don't.
- The phone's `File` can be opened for reading and writing at an offset
  ([expo-file-system](https://docs.expo.dev/versions/v57.0.0/sdk/filesystem/)), so no new native module.

## Plan

**Files online.** Every file goes in parts of 4 MiB, each locked by itself, up to 1 GB per file. A
stopped transfer goes on from the last part. Small files go first, newest items first. The item's
picture also gets a small copy (480 px JPEG) that only lists use. When Convex is full, text keeps
syncing and the page says so. The 25 MB line stays for GitHub, which refuses large files.

**Records on the phone.** One database per feature (`recordDb.ts`) and one trading loop
(`trade.ts`), used by Learn and Resources, online and over the phone link.
- An edit changes only what it names, so fields a newer computer adds survive.
- The phone reads before it sends, and joins comments from both sides; otherwise the newer edit wins.
- The phone sends nothing of Resources online until the computer has, because turning it on is
  decided there.

**Files on the phone.** Small pictures come by themselves and stay. A picture up to 8 MB opens by
itself; anything larger waits for a tap. The computer is asked first, then the online copy; one goes
on where the other stopped. Whole files are in the cache, which Android may clear.

**UI contract**
- Job: find something saved and use it. Primary action: open an item. Focal element: its picture and title.
- List: search, kinds, filter by type and tag, pull to refresh, touch and hold for actions.
- States: reading failed, never synced (how to), nothing saved, syncing, no matches, computer
  away, computer too old, sync error; for a file: size, progress, failed with the reason, on this phone.
- Not here: adding items or comments, a picture for a video that has none, playing inside Hari.

## Todos

- [x] Parts, small copies and the phone link's commands on the computer
- [x] Phone records, sync and files
- [x] More menu, list and item pages
- [ ] Deploy `cloud/sync` (the same deploy L-578 needs; nothing more changed on the server)
- [ ] New phone build, then the checklist below

**To check by hand**
1. More → Resources opens with a swipe right to close; the menu still fits on a small phone.
2. Without online sync, connected: the list fills; pictures appear; turn Wi-Fi off and it is still there.
3. With online sync and the computer off: the list, pictures and a file open.
4. A video over 25 MB on the computer: Settings → Connections says Syncing… until it is up; on the phone it
   downloads with a percentage and opens in the video app. Turn the network off halfway, tap again:
   it goes on from there.
5. Edit notes and tags on the phone; they show on the computer. Add a comment there meanwhile: both stay.
6. Delete on the phone: gone on the computer, and in the library's `.trash` folder.
7. Search, a kind, a type and a tag together; clear them.
8. Copy link, Copy picture, Share, Save to Downloads.
9. Learn still syncs, online and over the phone link.
10. TalkBack reads a row as its type and title, and offers More.

## Issues and fixes

- Mixing React hooks into the link sync file made its tests load React Native; the hook is in a file
  of its own (`useLinkSync.ts`).

## Learnings

- A file's size is part of its name online and on the phone, so a replaced file is a new one and
  never mixes with parts of the old.

## Done

Not yet.
