#!/usr/bin/env node
// Fork (Hari, L-482): the rename tool that turned the upstream app into Hari.
// Run it after every upstream merge so incoming code takes Hari's names
// (monocode2harimigration.md, section 7). It is one of the few files allowed
// to hold the former names, because it has to match them.
//
//   node scripts/rebrand.mjs                    # dry run: count what would change
//   node scripts/rebrand.mjs --apply            # rewrite files and git mv renamed paths
//   node scripts/rebrand.mjs --report out.txt   # also list every change
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
const root = isMain
  ? execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim()
  : null;
const dry = !process.argv.includes("--apply");
const reportIdx = process.argv.indexOf("--report");
const reportFile = reportIdx > 0 ? process.argv[reportIdx + 1] : null;

// The migration record's own file name must survive every run.
const KEEP = [["monocode2harimigration", "\u0000KEEP0\u0000"]];

// 1. Literal replacements, applied first and in order (most specific first).
export const LITERALS = [
  ["imnakul/hari---Multiagent-Harness-with-Task-Session-Manager", "imnakul/hari"],
  ["hari---Multiagent-Harness-with-Task-Session-Manager", "hari"],
  ["imnakul/monocode-clone", "imnakul/hari"],
  ["monocode-clone-hari", "hari"],
  ["monocode-clone", "hari"],
  ["mono-clone", "hari"],
  ["com.hardbeat920.monocode-mobile", "com.nakulsrivastava.hari.phone"],
  ["com.hardbeat920.monocodemobile", "com.nakulsrivastava.hari.phone"],
  ["com.hardbeat920.monocode", "com.nakulsrivastava.hari.phone"],
  ["com.monocode.", "com.nakulsrivastava.hari."],
  ["https://dl.usemono.dev/", "https://github.com/imnakul/hari/releases/latest/download/"],
  ["https://usemono.dev", "https://github.com/imnakul/hari"],
  ["usemono.dev", "github.com/imnakul/hari"],
  ["github.com/hardbeat920/monocode", "github.com/imnakul/hari"],
  ["hardbeat920/monocode", "imnakul/hari"],
  ["railmonospinnedchange", "railsakhaspinnedchange"],
  ["monoartifact", "sakhaartifact"],
  ["--mono-", "--sakha-"],
];

// 2. Phrases about the upstream project: keep the meaning, drop the name.
export const PHRASES = [
  [/\bupstream MonoCode\b/g, "upstream"],
  [/\bMonoCode upstream\b/g, "upstream"],
  [/\bUpstream MonoCode\b/g, "Upstream"],
  [/\bfork of MonoCode\b/g, "fork of the upstream app"],
];

// 3. Brand: any "monocode" (not "MonoCodex" = Mono + Codex).
const BRAND = /monocode(?![xX])/gi;
function brandCase(m) {
  if (m === m.toUpperCase()) return "HARI";
  if (m[0] === "M") return "Hari";
  return "hari";
}

// 4. Feature "Mono"/"Monos" -> "Sakha"/"Sakhas", on identifier-segment boundaries.
const FONT_BEFORE = /(?:font|system|sf|taste|geist|jetbrains|reddit|cascadia|ui)[-_]$|--$|(?:Font|Reddit|Geist|Cascadia|SF|Liberation|Roboto|Ubuntu|Sans|Plex|Fira|Space|Noto|Source|Courier|DejaVu|Nerd|JetBrains|IBM|Martian|Victor|Azeret|Intel One|Chivo|Overpass|Anonymous|Oxygen|Cousine|Inconsolata|Hack|Commit|Lucida Console|Menlo|Andale) $/;
const FONT_IDENT_BEFORE = /(?:JetBrains|SF|Geist|Cascadia|Fira|Roboto|Ubuntu|Noto|Plex|Reddit)$/;
const isLower = (c) => c !== undefined && /[a-z]/.test(c);
const isUpper = (c) => c !== undefined && /[A-Z]/.test(c);
const isAlnum = (c) => c !== undefined && /[A-Za-z0-9]/.test(c);

function featureReplace(text, fileExcludes) {
  let out = "";
  let last = 0;
  const re = /mono/gi;
  let m;
  while ((m = re.exec(text))) {
    const i = m.index;
    const w = m[0];
    const kind = w === "mono" ? "lower" : w === "Mono" ? "title" : w === "MONO" ? "upper" : null;
    if (!kind) continue;
    const p = text[i - 1];
    const n = text[i + 4];
    const n2 = text[i + 5];
    // boundary before
    let okBefore;
    if (kind === "title") okBefore = !isAlnum(p) || isLower(p) || /[0-9]/.test(p ?? "");
    else okBefore = !isAlnum(p);
    if (!okBefore) continue;
    // boundary after (+ plural)
    let plural = false;
    if (kind === "upper") {
      if (n === "S" && !/[A-Za-z]/.test(n2 ?? "")) plural = true;
      else if (/[A-Za-z]/.test(n ?? "")) continue;
    } else {
      if (n === "s" && !isLower(n2)) plural = true;
      else if (isLower(n)) continue;
    }
    // font and monochrome exclusions
    const before = text.slice(Math.max(0, i - 16), i);
    if (FONT_BEFORE.test(before)) continue;
    if (kind === "title" && FONT_IDENT_BEFORE.test(before)) continue;
    const ident = /[A-Za-z0-9_$]*$/.exec(before)[0] + text.slice(i, i + 24).match(/^[A-Za-z0-9_$]*/)[0];
    if (fileExcludes.some((x) => ident === x)) continue;
    const rep = kind === "upper" ? "SAKHA" : kind === "title" ? "Sakha" : "sakha";
    out += text.slice(last, i) + rep + (plural ? (kind === "upper" ? "S" : "s") : "");
    last = i + 4 + (plural ? 1 : 0);
    re.lastIndex = last;
  }
  return out + text.slice(last);
}

// Identifiers that contain "Mono" but mean "monochrome" or a font.
const FILE_EXCLUDES = {
  "src/features/sessions/ui/HarnessIcon.tsx": ["MonoIcon"],
  // MONO = the monospace font family
  "mobile/src/features/background/AsciiField.tsx": ["MONO"],
  "mobile/src/features/changes/ChangesView.tsx": ["MONO"],
  "mobile/src/features/changes/diffTheme.ts": ["MONO"],
  "mobile/src/features/files/CodeView.tsx": ["MONO"],
  "mobile/src/features/sessions/Markdown.tsx": ["MONO"],
  "mobile/src/features/sessions/SelectTextSheet.tsx": ["MONO"],
  // mono = monospace text style / flag
  "mobile/src/features/visuals/VisualTree.tsx": ["mono"],
  "mobile/src/features/visuals/charts.tsx": ["mono"],
  "ios/TranscriptPresentation.swift": ["mono"],
  "ios/TranscriptVisual.swift": ["mono"],
  // mono = the monochrome icon layer
  "mobile/scripts/hari-icons.mjs": ["mono", "monoLayer"],
};
const NO_FEATURE_DIRS = ["vendor/"];
// Files that must keep the former names: the one-time importers, this record
// and the license (the original copyright line).
const SKIP_FILES = [
  "src-tauri/src/legacy_import.rs",
  "src/platform/legacy/",
  "scripts/rebrand.mjs",
  "monocode2harimigration.md",
  "LICENSE",
  "mobile/LICENSE",
];

export function rebrand(text, path = "") {
  let t = text;
  for (const [a, b] of KEEP) t = t.split(a).join(b);
  for (const [a, b] of LITERALS) t = t.split(a).join(b);
  for (const [a, b] of PHRASES) t = t.replace(a, b);
  t = t.replace(BRAND, brandCase);
  if (!NO_FEATURE_DIRS.some((d) => path.startsWith(d))) {
    const excl = Object.entries(FILE_EXCLUDES).find(([f]) => path.endsWith(f))?.[1] ?? [];
    t = featureReplace(t, excl);
  }
  for (const [a, b] of KEEP) t = t.split(b).join(a);
  return t;
}

if (root) {
  const files = execFileSync("git", ["-C", root, "ls-files", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
  const report = [];
  let changed = 0;
  // content
  for (const f of files) {
    if (SKIP_FILES.some((s) => f === s || (s.endsWith("/") && f.startsWith(s)))) continue;
    const full = join(root, f);
    const buf = readFileSync(full);
    if (buf.includes(0)) continue; // binary
    const text = buf.toString("utf8");
    const next = rebrand(text, f);
    if (next !== text) {
      changed++;
      report.push(`content ${f}`);
      if (!dry) writeFileSync(full, next);
    }
  }
  // paths (rename files whose path changes)
  const renames = [];
  for (const f of files) {
    const to = rebrand(f, f);
    if (to !== f) renames.push([f, to]);
  }
  const targets = new Map();
  for (const [from, to] of renames) {
    if (targets.has(to)) throw new Error(`rename collision: ${from} and ${targets.get(to)} -> ${to}`);
    if (files.includes(to)) throw new Error(`rename target exists: ${from} -> ${to}`);
    targets.set(to, from);
  }
  for (const [from, to] of renames) {
    report.push(`rename ${from} -> ${to}`);
    if (!dry) {
      mkdirSync(dirname(join(root, to)), { recursive: true });
      execFileSync("git", ["-C", root, "mv", from, to]);
    }
  }
  const verb = dry ? "would change" : "changed";
  console.log(`${changed} files ${verb}, ${renames.length} paths ${dry ? "would be renamed" : "renamed"}`);
  if (reportFile) writeFileSync(reportFile, report.join("\n") + "\n");
}
