// Fork (Hari, L-506): the app's own notices, in place of Android's black
// alert for news that needs no answer ("Saved on this phone", "Message not
// sent"). One at a time; `NoticeHost` (./Notice) shows it. Kept apart from
// the view so any module can post one without loading the UI.

export type NoticeTone = "info" | "error";

export type Notice = { id: number; title: string; message?: string; tone: NoticeTone };

let current: Notice | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function subscribeNotice(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function currentNotice(): Notice | null {
  return current;
}

/** Shows a notice, replacing the one showing. Safe to call from anywhere. */
export function showNotice(title: string, message?: string, tone: NoticeTone = "info"): void {
  current = { id: nextId++, title, ...(message ? { message } : {}), tone };
  emit();
}

/** Hides that notice, if it is still the one showing. */
export function hideNotice(id: number): void {
  if (current?.id !== id) return;
  current = null;
  emit();
}
