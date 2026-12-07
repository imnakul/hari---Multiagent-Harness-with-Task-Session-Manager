// @vitest-environment happy-dom
import { afterEach, expect, it } from "vitest";
import { CHAT_BACKGROUND_OPACITY_DEFAULT } from "../../settings/model/appearance";
import { saveProjectChatBackgroundSettings } from "../../projects/model/projectChatBackground";
import { sakhaBackgroundKey, sakhaChatBackground } from "./sakhaBackground";

afterEach(() => localStorage.clear());

it("always shows a Sakha's background as a dimmed Haze", () => {
  expect(sakhaChatBackground("a")).toBeNull();
  saveProjectChatBackgroundSettings(sakhaBackgroundKey("a"), {
    path: "/bg/sakha.png",
    emptyOpacity: 0.6,
    sessionOpacity: 0.5,
    scope: "empty",
    effect: "dither",
  });
  expect(sakhaChatBackground("a")).toEqual({
    path: "/bg/sakha.png",
    emptyOpacity: CHAT_BACKGROUND_OPACITY_DEFAULT,
    sessionOpacity: CHAT_BACKGROUND_OPACITY_DEFAULT,
    scope: "all",
    effect: "gradient-blur",
  });
});
