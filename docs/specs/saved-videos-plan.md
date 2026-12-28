# Review — Saved links keep their video (L-581)

- Branch: `feature/happy-euler-dpqbyg` · Base commit: 028fd0b0 · Created: 2026-12-27 IST
- Tier: Large · Status: Review (built and tested in code; needs a try-out in the app on Windows, with YouTube and X)

## Idea

A saved video link keeps the video itself, its description and a transcript: to watch offline, search
and attach to a chat. An X post keeps its video beside its text. Same queue, marks and Fetch button as
pages (L-580). Decision: [DECISIONS.md](../DECISIONS.md), 2026-12-27.

## Research (2026-12-27)

- [yt-dlp](https://github.com/yt-dlp/yt-dlp) (Unlicense) supports the most sites and talks to them
  directly, X included, so no other company sees what is saved. It breaks when sites change and
  updates often.
- YouTube needs a JavaScript runtime for it ([EJS](https://github.com/yt-dlp/yt-dlp/wiki/EJS)); Deno
  is the recommended one, as it runs without access to files or the network.
- Sharper videos come as separate picture and sound, which ffmpeg joins.
- Not chosen: shipping the programs in the installer (about 100 MB more for everyone, and an old
  yt-dlp in every release), and using what is installed on the computer (often old or missing).

## Plan

- `resource_video.rs` runs yt-dlp in up to three steps: details, subtitles, video. What was had stays
  when a later step fails, so a video that is too large still has its transcript.
- **Programs:** downloaded once, when the owner turns saving on. Deno and ffmpeg are fixed versions
  with their checksums in the code. yt-dlp is the newest official release, checked against the
  checksum published with it; looked for every 3 days, and after a failure.
- **Size:** H.264 at most 720p by default (480p and 1080p in Settings). Over 1 GB, which is the most
  that syncs online, it takes a lower quality.
- **Queue:** a second one of the same kind, so a long video never holds up a post saved meanwhile.
- **Transcript:** written subtitles in the spoken language first, else the site's automatic ones;
  never a machine translation.
- The owner's own yt-dlp settings, plugins and browser sign-ins are not used.

## UI contract

- Settings → Resources → Videos: Save videos (off at first), Quality, Programs with Remove.
- Item: `Save video`, `Saving the video… 42%` with Stop, `Video saved · 10:32`, or why not with
  `Try again`. The kept video plays at the top. While saving is off: `Turn on saving videos`.
- Toolbar: `Fetching 3 of 29 · video 1 of 4, 42%`. Videos count only while saving is on.
- A video file the owner removed isn't fetched again by itself.

## Todos

- [x] Programs, saving, Stop, clean-up; progress
- [x] Queue, marks, item, settings, phone
- [x] Checked with the real programs and a public test video on Linux
- [ ] Try-out below

**To check by hand (Windows)**
1. Settings → Resources → Videos: turn on. Percent, then on. If Windows Security stops yt-dlp, note what it says.
2. Save a short YouTube link: percent, then a tick; the video plays at the top; the transcript is right.
3. A long YouTube video: save a blog link meanwhile; the blog is done first. Then Stop the video.
4. An X post with a video, from Chrome and shared from the phone: text and video both.
5. An Instagram reel and a TikTok. A private or removed video: amber mark and the reason.
6. Delete an item while its video is being saved: no error, and it is gone.
7. Close Hari during a download: no `yt-dlp` or `ffmpeg` left in Task Manager.
8. 480p in Settings, then `Save again`: the smaller file replaces the old one.
9. On the phone: the video under Files opens, the transcript shows, and the state of one that isn't saved.
10. Attach a video to a chat and ask about what is said in it.

## Issues and fixes

- Some sites give subtitles in a form that can't be turned into text; that no longer matters to the video.
- Automatic subtitles repeat each line; the transcript says each one once.

## Learnings

- This cloud session can't reach YouTube, X's video servers, Instagram or TikTok, and re-signs HTTPS, so
  the app's own download of the programs was tested against a local server.
- Windows code can be checked on Linux: `cargo check --lib --target x86_64-pc-windows-gnu` with `gcc-mingw-w64-x86-64`
  installed and an empty `<target>/x86_64-pc-windows-gnu/debug/build/build` folder, which `tauri-build` looks for.

## Done

Not yet.
