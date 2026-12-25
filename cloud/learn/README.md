# Learn sync: the Convex side

The functions Hari's Learn page uses to stay the same on the computer and the phone. They run in
your own Convex project. Hari encrypts every record before it leaves a device, with keys made from
your recovery code, so Convex sees only sizes and times.

## Put them in a Convex project

1. In the Convex dashboard, make a project, then a **production deploy key** (Settings → Deploy keys).
2. Put it in `.env.local` at the root of this repo, which git ignores:
   `CONVEX_DEPLOY_KEY=prod:...`
3. Run:

   ```sh
   cd cloud/learn
   npm install
   npm run deploy
   ```

The key is needed only to deploy. The apps never read it.

## Turn sync on

1. On the computer: Settings → General → Learn sync → **Set up**. Paste the project's address
   (`https://….convex.site` or `https://….convex.cloud`) and choose **Turn on sync**.
2. Save the recovery code in a password manager. Nobody can reset it.
3. On the phone: Learn → the menu at the top → **Sync** → **Scan the code**.

Another computer, or another Hari app on the same one, joins with **I have a recovery code**.

## How it works

- `convex/schema.ts`: one `copies` row (a hash of the access token) and the locked `records`.
  The first device to turn sync on claims the project; only its recovery code opens it after that.
- `convex/http.ts`: `POST /learn/open`, `/learn/sync` and `/learn/erase`, each with the token as a
  Bearer header.
- The newer copy of a record wins. A deletion is a record too, so it reaches the other devices.
- `src-tauri/src/learn_cloud.rs` and `mobile/src/features/learn/cloudCrypto.ts` lock records in the
  same format; `src-tauri/testdata/learn_cloud.json` keeps them equal.

`npm run live-check` tries the deployed functions with made-up records, then erases them. It only
runs on a project nobody has claimed yet.
