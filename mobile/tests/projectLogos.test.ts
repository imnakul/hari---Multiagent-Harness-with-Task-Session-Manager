import { beforeEach, describe, expect, it, vi } from "vitest";

import { clearProjectLogos, loadProjectLogo } from "@/features/workspace/projectLogos";

vi.mock("@/features/connection/ConnectionProvider", () => ({ useConnection: () => ({}) }));

beforeEach(() => clearProjectLogos());

function desktop(reply: () => Promise<unknown>) {
  const command = vi.fn((_method: string, _params?: object) => reply());
  // The desktop's reply is untyped JSON; the real `command` asserts T the same way.
  const typed = <T,>(method: string, params?: object) => command(method, params) as Promise<T>;
  return Object.assign(typed, { spy: command });
}

describe("loadProjectLogo (Hari, L-428)", () => {
  it("asks the desktop for a project's logo by ID, once per version", async () => {
    const command = desktop(async () => ({ mimeType: "image/png", data: "UE5H" }));
    await expect(loadProjectLogo(command, "p1", "a.1")).resolves.toBe("data:image/png;base64,UE5H");
    await loadProjectLogo(command, "p1", "a.1");
    expect(command.spy).toHaveBeenCalledTimes(1);
    expect(command.spy).toHaveBeenCalledWith("project.logo", { projectId: "p1" });
    await loadProjectLogo(command, "p1", "a.2");
    expect(command.spy).toHaveBeenCalledTimes(2);
  });

  it("rejects a reply that isn't an image, and tries again next time", async () => {
    let reply: unknown = { mimeType: "text/html", data: "PGI+" };
    const command = desktop(async () => reply);
    await expect(loadProjectLogo(command, "p1", "a.1")).rejects.toThrow("no logo");
    reply = { mimeType: "image/png", data: "" };
    await expect(loadProjectLogo(command, "p1", "a.1")).rejects.toThrow("no logo");
    reply = { mimeType: "image/png", data: "UE5H" };
    await expect(loadProjectLogo(command, "p1", "a.1")).resolves.toBe("data:image/png;base64,UE5H");
    expect(command.spy).toHaveBeenCalledTimes(3);
  });

  it("forgets a failed fetch so a later look retries", async () => {
    let fail = true;
    const command = desktop(async () => {
      if (fail) throw new Error("Desktop is busy; try again");
      return { mimeType: "image/png", data: "UE5H" };
    });
    await expect(loadProjectLogo(command, "p1", "a.1")).rejects.toThrow("busy");
    fail = false;
    await expect(loadProjectLogo(command, "p1", "a.1")).resolves.toContain("UE5H");
  });
});
