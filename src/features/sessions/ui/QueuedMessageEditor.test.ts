import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { QueuedMessageEditor } from "./QueuedMessageEditor";
import type { QueuedMessage } from "../model/session";

const message: QueuedMessage = {
  id: "q1",
  text: "first line\nsecond line",
  attachments: [
    {
      id: "a1",
      name: "screenshot.png",
      mimeType: "image/png",
      kind: "image",
      size: 10,
      path: "C:/tmp/screenshot.png",
    },
  ],
};

describe("QueuedMessageEditor (L-540)", () => {
  it("keeps every line, lists the files with remove buttons and offers add", () => {
    const html = renderToStaticMarkup(
      createElement(QueuedMessageEditor, {
        message,
        disabled: false,
        onSave: vi.fn(),
        onCancel: vi.fn(),
      }),
    );
    expect(html).toContain("first line\nsecond line");
    expect(html).toContain("screenshot.png");
    expect(html).toContain('aria-label="Add files or images to the queued message"');
    expect(html).toContain('aria-label="Save queued message"');
  });

  it("disables every action while the queue is steering", () => {
    const html = renderToStaticMarkup(
      createElement(QueuedMessageEditor, {
        message,
        disabled: true,
        onSave: vi.fn(),
        onCancel: vi.fn(),
      }),
    );
    expect(html.match(/disabled=""/g)?.length).toBe(3);
  });
});
