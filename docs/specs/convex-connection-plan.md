# Review — One online connection that features plug into (L-578)

- Branch: `feature/happy-euler-dpqbyg` · Base commit: 1437dddb · Created: 2026-12-27 IST
- Tier: Large · Status: Review (built and tested in code; needs a deploy and a try-out)

## Idea

Learn already syncs through the user's own Convex project (L-565). Take that connection out of
Learn, put it in Settings → Connections, and let any feature plug into it. Resources is the second
one. GitHub stays as an optional backup. Decision: [DECISIONS.md](../DECISIONS.md), 2026-12-27.

Next, not in this spec: the Resources list on the phone ([phone-resources-plan.md](phone-resources-plan.md)), then
fuller saves (text, pictures, video).

## Research

- Learn's engine was already general: locked records, one counter, "newer wins", deletions as
  records. Only names, one table and one address tied it to Learn.
- Resources are folders on disk (`item.json`, notes, files), and people edit them outside Hari, so
  the computer compares the folder with what was last synced instead of trusting an event.
- Convex limits, checked 2026-12-27: the Free plan has 1 GB of file storage and 1 GB of file
  bandwidth a month. An HTTP action's answer may be 100 MiB at most.
  Sources: [limits](https://docs.convex.dev/production/state/limits),
  [HTTP actions](https://docs.convex.dev/functions/http-actions),
  [uploads](https://docs.convex.dev/file-storage/upload-files), [pricing](https://www.convex.dev/pricing).

## Plan

**A feature is a `Space`**, with the same id in every place:

| Where | What it says |
|---|---|
| `src-tauri/src/cloud_sync/mod.rs` → `SPACES` | its table, how to collect and take in changes, its files if any |
| `src/features/cloud-sync/model/cloudSpaces.ts` | its name and text in Settings |
| `mobile/src/features/cloud/cloudSpaces.ts` | where the phone keeps its records |

`cloudSpaces.test.ts` fails when the computer's two lists differ. The steps for a new feature are in
[cloud/sync/README.md](../../cloud/sync/README.md).

**Decided**
- One project, one recovery code, one phone link. Each feature has its own switch, status and error,
  so one that fails doesn't stop the others.
- An existing Learn link carries over. Learn keeps its first server address, so it works before the
  project is deployed again. Resources starts off there; in a new set-up both are on.
- Names inside the locks still say Learn: changing them would lock people out of their copy.
- Resources: the folder stays the main copy. For one item the newer edit wins and comments from
  both sides are kept. Only Delete in Hari deletes online; a folder that is missing (another drive,
  a moved library) deletes nothing.
- Files go online encrypted, before the record that names them. The first version stopped at 25 MB;
  since L-579 they go in parts, up to 1 GB each ([phone-resources-plan.md](phone-resources-plan.md)).
- An open item takes in an edit from another device, unless one made here is still being saved.
- GitHub backup has a switch, on by default as before. Off leaves the folder and history alone.

**UI contract** (Settings → Connections → Online sync)
- Job: connect once, choose what syncs. Primary action: Set up, later Sync now.
- States: not set up, setting up, wrong address or code, first sync, synced, syncing, one feature's
  error, the connection's error (said once), online copy deleted elsewhere, confirm before deleting.

## Todos

- [x] Server: `space` on records, `/sync`, `/file/*`; folder renamed to `cloud/sync`
- [x] Computer engine, with the old Learn link moved over
- [x] Resources: records and files
- [x] Settings card, bar buttons for Learn and Resources, GitHub backup switch
- [x] Phone: shared connection, Settings → Online sync
- [ ] Deploy `cloud/sync` to the real project (needs the deploy key)
- [ ] Try on Windows and a phone: the checklist below

**To check by hand**
1. After updating, Settings → Connections → Online sync shows Learn already on, without linking again.
2. Before the deploy: turning Resources on says the project needs the newest functions; Learn still syncs.
3. After the deploy: Resources syncs; its files show in the Convex dashboard and can't be read there.
4. A second Hari on the computer joins with the recovery code; an item, a comment, a picture and a
   deletion made on one side reach the other.
5. Edit an item's file outside Hari, then Sync now: the edit goes online.
6. Turn GitHub backup off: no commits or pushes; its rows are hidden.
7. Phone: Settings → Online sync opens, still linked; Learn → menu → Sync shows the same page.

## Issues and fixes

- A failing file store answered 5xx, which would have sent large uploads again every five minutes.
  It now says so once and waits for the next sync.

## Learnings

- `convex dev` can't run without reaching convex.dev, so the functions were tested with
  `convex-test` and the live check's own steps.

## Done

Not yet.
