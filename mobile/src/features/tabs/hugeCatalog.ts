// Fork (Hari, L-425): every free Hugeicon, for the place icon picker.
//
// The catalog is several megabytes of drawings, so it loads only when the
// picker first opens (a dynamic import), never at launch. An icon once picked
// is stored with its own drawing (see placeIcons.ts), so showing it doesn't
// load this.
import type { IconSvgElement } from "@hugeicons/react-native";

export type HugeIcon = {
  /** The export name, as `Folder01Icon`. */
  name: string;
  /** Lower-case words to search, as "folder 01". */
  words: string;
  svg: IconSvgElement;
};

/** Words in an export name: `AiBrain02Icon` → "ai brain 02". */
export function iconWords(name: string): string {
  return name
    .replace(/Icon$/, "")
    .replace(/([a-z])([A-Z0-9])/g, "$1 $2")
    .replace(/([0-9])([A-Za-z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .toLowerCase();
}

/**
 * One entry per icon from the package's exports: it exports each drawing
 * under several names (`FooIcon`, `FooFreeIcons`, and older aliases), so only
 * the `…Icon` name is kept, and a drawing already seen is skipped.
 */
export function catalogFrom(exports: Record<string, unknown>): HugeIcon[] {
  const seen = new Set<unknown>();
  const icons: HugeIcon[] = [];
  for (const [name, value] of Object.entries(exports)) {
    if (!name.endsWith("Icon") || !Array.isArray(value) || seen.has(value)) continue;
    seen.add(value);
    // The package's own shape, the one HugeiconsIcon draws.
    icons.push({ name, words: iconWords(name), svg: value as IconSvgElement });
  }
  return icons.sort((a, b) => a.name.localeCompare(b.name));
}

/** The icons whose name has every word typed, at the start of a word. */
export function searchIcons(icons: readonly HugeIcon[], query: string): readonly HugeIcon[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return icons;
  return icons.filter((icon) => {
    const words = icon.words.split(" ");
    return terms.every((term) => words.some((word) => word.startsWith(term)));
  });
}

let loading: Promise<HugeIcon[]> | undefined;

/** The whole catalog, loaded once; a failed load is tried again next time. */
export function loadHugeCatalog(): Promise<HugeIcon[]> {
  loading ??= import("@hugeicons/core-free-icons")
    .then((module) => {
      // A module namespace is a record of its exports; its typed shape lists
      // each by name, which this walks generically.
      const icons = catalogFrom(module as unknown as Record<string, unknown>);
      // No drawings means the wrong module came back (a dev app on a stale
      // bundle does this), so it reads as a failed load, not an empty catalog.
      if (icons.length === 0) throw new Error("The icon catalog loaded empty.");
      return icons;
    })
    .catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
  return loading;
}
