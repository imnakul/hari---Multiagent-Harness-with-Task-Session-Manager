#!/usr/bin/env node
/**
 * Sets Hari's version in every file that carries it.
 *
 * Versions are MAJOR.MINOR.BUILD. Every release from `main` bumps BUILD;
 * MINOR and MAJOR move only when asked for ("#minor" / "#major" in a pushed
 * commit message, or the bump picked in the Hari release workflow).
 *
 *   node scripts/bump-version.mjs 0.16.93        set this exact version
 *   node scripts/bump-version.mjs --bump build   0.16.93 -> 0.16.94
 *   node scripts/bump-version.mjs --bump minor   0.16.94 -> 0.17.0
 *   node scripts/bump-version.mjs --bump major   0.17.0  -> 1.0.0
 *   node scripts/bump-version.mjs --next build   print the next version only
 *
 * The phone app reads the same version (mobile/app.config.js) and turns it
 * into Android's build number, so MINOR stays below 100 and BUILD below 10000.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** @typedef {"build" | "minor" | "major"} BumpLevel */

export const BUMP_LEVELS = /** @type {const} */ (["build", "minor", "major"]);
const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;
const MAX_MINOR = 99;
const MAX_BUILD = 9999;

/**
 * Checks a MAJOR.MINOR.BUILD version and returns its three numbers.
 * @param {string} version
 * @returns {[number, number, number]}
 */
export function parseVersion(version) {
  const match = VERSION.exec(version);
  if (!match) throw new Error(`Not a MAJOR.MINOR.BUILD version: ${version}`);
  const [major, minor, build] = match.slice(1).map(Number);
  if (minor > MAX_MINOR) throw new Error(`MINOR must stay at or below ${MAX_MINOR}: ${version}`);
  if (build > MAX_BUILD) throw new Error(`BUILD must stay at or below ${MAX_BUILD}: ${version}`);
  return [major, minor, build];
}

/**
 * The version after `current` for a bump level. A release version that still
 * has a pre-release part (such as 0.16.0-local92) bumps to MAJOR.MINOR.(N+1)
 * for build, so the first Hari release continues the build count.
 * @param {string} current
 * @param {BumpLevel} level
 * @returns {string}
 */
export function nextVersion(current, level) {
  const local = /^(\d+)\.(\d+)\.0-local(\d+)$/.exec(current);
  if (local && level === "build") {
    return `${local[1]}.${local[2]}.${Number(local[3]) + 1}`;
  }
  const [major, minor, build] = parseVersion(local ? `${local[1]}.${local[2]}.0` : current);
  let next;
  if (level === "major") next = `${major + 1}.0.0`;
  else if (level === "minor") next = `${major}.${minor + 1}.0`;
  else if (level === "build") next = `${major}.${minor}.${build + 1}`;
  else throw new Error(`Unknown bump level: ${level} (use ${BUMP_LEVELS.join(", ")})`);
  parseVersion(next);
  return next;
}

/**
 * Picks the bump level from commit messages: "#major" wins over "#minor",
 * anything else is a build bump.
 * @param {string[]} messages
 * @returns {BumpLevel}
 */
export function levelFromMessages(messages) {
  const text = messages.join("\n");
  if (/(^|\s)#major\b/i.test(text)) return "major";
  if (/(^|\s)#minor\b/i.test(text)) return "minor";
  return "build";
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** @param {string} path @param {RegExp} pattern @param {string} replacement */
function replaceFirst(path, pattern, replacement) {
  const text = readFileSync(path, "utf8");
  const next = text.replace(pattern, replacement);
  if (next === text && !pattern.test(text)) {
    throw new Error(`failed to update ${path}`);
  }
  writeFileSync(path, next);
}

/** Writes `version` into every file that carries the app version. */
export function setVersion(version) {
  parseVersion(version);
  replaceFirst(join(root, "package.json"), /("version": ")[^"]+(")/, `$1${version}$2`);
  // The lockfile carries the version twice: at the top and on the root
  // package (anchored on `packages`, as the top repeats the name/version pair).
  replaceFirst(
    join(root, "package-lock.json"),
    /^(\{\n\s*"name": "hari-desktop",\n\s*"version": ")[^"]+(")/,
    `$1${version}$2`,
  );
  replaceFirst(
    join(root, "package-lock.json"),
    /("packages": \{\n\s*"": \{\n\s*"name": "hari-desktop",\n\s*"version": ")[^"]+(")/,
    `$1${version}$2`,
  );
  replaceFirst(join(root, "Cargo.toml"), /^(version = ")[^"]+(")/m, `$1${version}$2`);
  replaceFirst(join(root, "src-tauri/tauri.conf.json"), /("version": ")[^"]+(")/, `$1${version}$2`);
  replaceFirst(join(root, "Cargo.lock"), /(name = "hari"\nversion = ")[^"]+(")/, `$1${version}$2`);
}

function main() {
  const args = process.argv.slice(2);
  const current = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
  try {
    if (args[0] === "--next" || args[0] === "--bump") {
      const next = nextVersion(current, /** @type {BumpLevel} */ (args[1] ?? "build"));
      if (args[0] === "--bump") setVersion(next);
      console.log(next);
      return;
    }
    if (!args[0]) throw new Error("usage: npm run set-version -- 0.16.93 | --bump build|minor|major");
    setVersion(args[0]);
    console.log(args[0]);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
