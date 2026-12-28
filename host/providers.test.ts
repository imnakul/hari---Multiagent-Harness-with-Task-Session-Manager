import { expect, it } from "vitest";
import {
  REMOTE_PROVIDERS,
  isRemoteProvider,
  requireHostDescriptor,
  type RemoteProvider,
} from "../src/features/connections/model/protocol";
import { hostProviders } from "./providers";
import { HARNESSES } from "../src/features/sessions/model/session";

/** They need the desktop app's own bridge; ACP agents remain remotely supported. */
const DESKTOP_ONLY = ["antigravity-cli", "command-code"];

it("exposes supported harnesses through the host and rejects desktop-only ones", () => {
  expect(Object.keys(hostProviders).sort()).toEqual(
    [...REMOTE_PROVIDERS].sort(),
  );
  expect([...REMOTE_PROVIDERS].sort()).toEqual(
    HARNESSES.filter((provider) => !DESKTOP_ONLY.includes(provider)).sort(),
  );
  for (const provider of DESKTOP_ONLY) {
    expect(isRemoteProvider(provider)).toBe(false);
    expect(() => requireHostDescriptor({
      protocolVersion: 1,
      environmentId: "host",
      name: "fixture",
      providers: [provider as RemoteProvider],
      capabilities: [],
    })).toThrow("incompatible MonoCode Host");
  }
  for (const provider of REMOTE_PROVIDERS) {
    expect(isRemoteProvider(provider)).toBe(true);
    expect(hostProviders[provider].send).toBeTypeOf("function");
    expect(hostProviders[provider].cancel).toBeTypeOf("function");
    expect(hostProviders[provider].bind).toBeTypeOf("function");
    expect(hostProviders[provider].approve).toBeTypeOf("function");
  }
  expect(
    requireHostDescriptor({
      protocolVersion: 1,
      environmentId: "host",
      name: "fixture",
      providers: [...REMOTE_PROVIDERS],
      capabilities: [],
    }).providers,
  ).toHaveLength(REMOTE_PROVIDERS.length);
});
