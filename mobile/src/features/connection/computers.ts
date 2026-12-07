// Fork (Hari, L-480): the computers this phone is paired with. Hari works with
// one at a time (the active pairing, kept where it always was so the share
// sheet's background send finds it); the others wait here, each with its own
// saved workspace, place memory and Share outbox, keyed by its fingerprint.
import type { Address, Desktop } from "./nativeLink";

function isAddress(value: unknown): value is Address {
  if (!value || typeof value !== "object") return false;
  const address = value as Record<string, unknown>;
  return typeof address.host === "string" && typeof address.port === "number";
}

/** A stored desktop, checked field by field, as storage is outside our types. */
export function isDesktop(value: unknown): value is Desktop {
  if (!value || typeof value !== "object") return false;
  const desktop = value as Record<string, unknown>;
  return (
    typeof desktop.name === "string" &&
    typeof desktop.fingerprint === "string" &&
    desktop.fingerprint.length > 0 &&
    typeof desktop.deviceId === "string" &&
    Array.isArray(desktop.addresses) &&
    desktop.addresses.every(isAddress)
  );
}

function parseDesktop(stored: string | null): Desktop | null {
  if (!stored) return null;
  try {
    const value: unknown = JSON.parse(stored);
    return isDesktop(value) ? value : null;
  } catch {
    // A damaged entry reads as unpaired; pairing again writes a clean one.
    return null;
  }
}

/** The stored list, without damaged entries or repeats of one computer. */
export function parseComputers(stored: string | null): Desktop[] {
  if (!stored) return [];
  try {
    const value: unknown = JSON.parse(stored);
    if (!Array.isArray(value)) return [];
    return value.filter(isDesktop).reduce<Desktop[]>(withComputer, []);
  } catch {
    // A damaged list reads as empty; the active computer is added back below.
    return [];
  }
}

/** The list with this computer in its old place, updated, or added at the end. */
export function withComputer(list: readonly Desktop[], desktop: Desktop): Desktop[] {
  const index = list.findIndex((item) => item.fingerprint === desktop.fingerprint);
  if (index < 0) return [...list, desktop];
  return list.map((item, at) => (at === index ? desktop : item));
}

export function withoutComputer(list: readonly Desktop[], fingerprint: string): Desktop[] {
  return list.filter((item) => item.fingerprint !== fingerprint);
}

/**
 * The computers and the one in use, read at start. A phone paired before
 * L-480 has only the active pairing: it becomes the first in the list.
 * `changed` says the list must be written back (new entry or new addresses).
 */
export function restoreComputers(
  storedList: string | null,
  storedActive: string | null,
): { computers: Desktop[]; active: Desktop | null; changed: boolean } {
  const computers = parseComputers(storedList);
  const active = parseDesktop(storedActive);
  if (!active) return { computers, active: null, changed: false };
  // The active pairing has the freshest addresses.
  const merged = withComputer(computers, active);
  return { computers: merged, active, changed: JSON.stringify(merged) !== JSON.stringify(computers) };
}

/** Which computer to use after removing one: the next in the list, else the one before. */
export function nextComputer(list: readonly Desktop[], removed: string): Desktop | null {
  const index = list.findIndex((item) => item.fingerprint === removed);
  const rest = withoutComputer(list, removed);
  if (!rest.length) return null;
  return rest[Math.min(Math.max(index, 0), rest.length - 1)] ?? null;
}
