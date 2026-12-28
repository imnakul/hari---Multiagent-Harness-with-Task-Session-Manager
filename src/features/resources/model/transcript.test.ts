import { describe, expect, it } from "vitest";
import { plainMarkdown, transcriptOf } from "./transcript";

describe("a transcript (L-581)", () => {
  it("joins written subtitles into paragraphs with their time", () => {
    const vtt = `WEBVTT\r
Kind: captions\r
\r
1\r
00:00:03.837 --> 00:00:07.299 align:start\r
Captain&#39;s log, <i>stardate</i> 41636.9.\r
\r
00:00:07.466 --> 00:00:11.845\r
As feared, our\r
examination &amp; survey.\r
\r
01:02:12.012 --> 01:02:16.475\r
Later.`;
    expect(transcriptOf(vtt)).toBe(
      "**0:03** Captain's log, stardate 41636.9. As feared, our examination & survey.\n\n**1:02:12** Later.",
    );
  });

  it("says each line of rolling automatic subtitles once", () => {
    const vtt = `WEBVTT

00:00:00.000 --> 00:00:02.000 align:start position:0%
 
so<00:00:00.500><c> springs</c><00:00:01.000><c> feel</c>

00:00:02.000 --> 00:00:02.010 align:start position:0%
so springs feel
 

00:00:02.010 --> 00:00:04.000 align:start position:0%
so springs feel
natural<00:00:02.500><c> [Music]</c>

00:00:04.000 --> 00:00:04.010 align:start position:0%
natural [Music]
 `;
    expect(transcriptOf(vtt)).toBe("**0:00** so springs feel natural \\[Music\\]");
  });

  it("breaks a paragraph after about a minute, also without punctuation", () => {
    const cue = (at: number, text: string): string =>
      `00:0${Math.floor(at / 60)}:${String(at % 60).padStart(2, "0")}.000 --> 00:09:00.000\n${text}`;
    const vtt = ["WEBVTT", cue(0, "one"), cue(50, "two."), cue(65, "three"), cue(130, "four"), cue(160, "five")].join("\n\n");
    expect(transcriptOf(vtt).split("\n\n")).toEqual(["**0:00** one two.", "**1:05** three four", "**2:40** five"]);
  });

  it("is empty without words", () => expect(transcriptOf("WEBVTT\n\n")).toBe(""));

  it("keeps plain words plain, and links whole", () => {
    expect(plainMarkdown("#tag *a* <b>\n1. x https://a.b/c_d_e\n- y")).toBe(
      "\\#tag \\*a\\* \\<b\\>\n1\\. x https://a.b/c_d_e\n\\- y",
    );
  });
});
