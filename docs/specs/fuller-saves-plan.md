# Review — Saved posts and blogs keep their full text (L-580)

- Branch: `feature/happy-euler-dpqbyg` · Base commit: da1f52cf · Created: 2026-12-27 IST
- Tier: Large · Status: Review (built and tested in code; needs a try-out in the app, Chrome and on the phone)

## Idea

A saved link keeps what it says, not only its title: readable offline on the computer and the phone,
searchable, and attachable to a chat. It happens at once on saving. Each item shows whether it was
fetched and can be tried again, and one button fetches everything that is missing, like Analyse.
Decision: [DECISIONS.md](../DECISIONS.md), 2026-12-27. Videos come next, not in this step.

## Research

- **Articles:** [Defuddle](https://github.com/kepano/defuddle) (MIT) finds the article in a page and
  writes Markdown. Only its synchronous `parse()` is used: `parseAsync()` can ask FxTwitter, an
  unofficial X service, which would then see every saved link.
- **X posts:** [X's oEmbed](https://docs.x.com/x-for-websites/oembed-api) needs no key. Checked with
  real posts on 2026-12-27: it gives the text, author and date, no pictures, and cuts long posts.
- An online record may be 400,000 bytes (`JSON_MAX` in `resource_cloud.rs`), so text stops at 220,000.

## Plan

- `item.json` gets `content`: status, text (Markdown), author, date, its picture files, and the
  error or that it is partial. It syncs with the item, so Rust and Convex need no change for it.
- `pageContent.ts` reads a page or a post. `resourceFetch.ts` runs the queue: one page at a time, up
  to 12 pictures. `resourceQueue.ts` is Analyse's queue, now shared by both.
- **By itself:** right after a save, from anywhere. Once a minute the main window also takes links
  of the last 7 days that nobody fetched (shared from the phone), and tries a site that was down
  again after 6 hours. Older links wait for the button.
- **Offline:** the queue waits and goes on when the connection is back.
- **Extension:** sends the open page's HTML, without scripts, styles, frames and form fields, to
  Hari on the same computer. That is how pages behind a sign-in, and whole X posts, are kept.
- **Not fetched:** GitHub repositories, videos, pictures, files, and saves that are a selection.

## UI contract

- Toolbar: `Fetch 12` beside Analyse; `Fetching 3 of 12` with Stop; hidden when nothing is missing.
- Card and row: tick (full text saved), spinner, waiting, amber mark (failed), nothing before.
- Item: text folded after its start, Fetch / Try again / Fetch again, the reason when it failed.
- Filter: "Not fetched yet", which includes failed ones.
- Phone: shows the text, or why there is none. Fetching is the computer's job.

## Todos

- [x] Reading pages and posts; queue, retry, offline, Stop
- [x] Marks, button, filter, item section
- [x] Extension sends the open page; phone shows the text
- [x] Real X replies read correctly
- [ ] Try-out below
- [x] Videos: [saved-videos-plan.md](saved-videos-plan.md) (L-581)

**To check by hand**
1. Save a blog link on the Resources page: spinner, then a tick; the item shows the article and pictures.
2. Settings → Resources → Chrome extension → Load extension, then reload it in Chrome (1.1.0). Save an
   X post with pictures from its page, and one from the timeline by its link: the right post, whole.
3. Save a page that needs a sign-in from Chrome: its text is there.
4. Share an X post from the phone: it is fetched on the computer within a few minutes, and then shows on the phone.
5. `Fetch N` on the old library: progress, Stop, start again, and the notice at the end.
6. Turn the network off, save a link: "Waiting for the internet"; turn it on: it goes on.
7. A dead link: amber mark, the reason, Try again.
8. Edit an item's title while its page is being fetched: both stay.
9. Search for a word that is only in an article.
10. Attach an article to a chat and ask about it.

## Issues and fixes

- An editor open during a fetch would have written the item back without its text. Writes now go one
  after another, and only the fetcher changes `content`.
- A bot check page ("Client Challenge") read as an article. Such pages now count as failed.

## Learnings

- X changes its page often, so a post is found by its link and time, not only by `data-testid`.

## Done

Not yet.
