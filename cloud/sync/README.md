# Online sync: the Convex side

The functions Hari uses to stay the same on the computer and the phone. They run in your own
Convex project. One connection serves every feature that plugs in: Learn and Resources today.
Hari encrypts every record and file before it leaves a device, with keys made from your recovery
code, so Convex sees only sizes, times and which feature something belongs to.

## Put them in a Convex project

1. In the Convex dashboard, make a project, then a **production deploy key** (Settings → Deploy keys).
2. Put it in `.env.local` at the root of this repo, which git ignores:
   `CONVEX_DEPLOY_KEY=prod:...`
3. Run:

   ```sh
   cd cloud/sync
   npm install
   npm run deploy
   ```

The key is needed only to deploy. The apps never read it.

**Set up before L-578 (when this folder was `cloud/learn`)?** Run the three commands again, on the
same project. Learn keeps syncing either way; Resources needs the new functions. Nothing online is
lost, and the recovery code stays the same.

## Turn sync on

1. On the computer: Settings → Connections → Online sync → **Set up**. Paste the project's address
   (`https://….convex.site` or `https://….convex.cloud`), choose what to sync, then **Turn on sync**.
2. Save the recovery code in a password manager. Nobody can reset it.
3. On the phone: Settings → **Online sync** → **Scan the code**.

Another computer, or another Hari app on the same one, joins with **I have a recovery code**.

## How it works

- `convex/schema.ts`: one `copies` row (a hash of the access token), the locked `records` with the
  feature they belong to (`space`; none means Learn), and the locked `files`.
  The first device to turn sync on claims the project; only its recovery code opens it after that.
- `convex/http.ts`, each with the token as a Bearer header:
  - `/learn/open`, `/learn/sync`, `/learn/erase`: from the first version, still used.
  - `/sync`: the same trade as `/learn/sync`, for the feature named in `space`.
  - `/file/put`, `/file/get`, `/file/drop`: one file or part of a file, up to 25 MB. Hari sends
    everything in parts of 4 MB, so a file can be larger than one request.
- The newer copy of a record wins. A deletion is a record too, so it reaches the other devices.
- `src-tauri/src/cloud_sync/lock.rs` and `mobile/src/features/cloud/cloudCrypto.ts` lock records in
  the same format; `src-tauri/testdata/cloud_sync.json` keeps them equal.

`npm run live-check` tries the deployed functions with made-up records and files, then erases them.
It only runs on a project nobody has claimed yet.

## Plug in another feature

The server needs no change. Pick one id and use it in all three places:

1. **Computer engine:** describe its records as a `Space` and add it to `SPACES` in
   `src-tauri/src/cloud_sync/mod.rs`. `learn.rs` is the smallest example; `resource_cloud.rs` also
   sends files. Call `cloud_sync::changed(app, &SPACE)` after each change.
2. **Computer settings:** name it in `src/features/cloud-sync/model/cloudSpaces.ts`. Its switch and
   status then appear in Settings, and `<CloudSyncButton space="…" />` can go in its own bar.
3. **Phone:** add it to `mobile/src/features/cloud/cloudSpaces.ts` with where its records are kept.
