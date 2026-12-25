import { PROFILE_SETTING, type LearnTables, type LearnWrite } from "./types";
import { isLearnRecord } from "./validate";

export type LearnImport = { writes: LearnWrite[]; attempts: number; examples: number };

/**
 * Reads an import file: `{version: 1, profile, attempts, examples}`. Records
 * already here are left alone, so importing twice changes nothing and "About
 * you" is only filled when it is empty.
 */
export function parseLearnImport(raw: string, tables: LearnTables): LearnImport {
  let file: unknown;
  try {
    file = JSON.parse(raw);
  } catch {
    throw new Error("This isn't a Learn file.");
  }
  if (typeof file !== "object" || file === null || (file as { version?: unknown }).version !== 1) {
    throw new Error("This isn't a Learn file.");
  }
  const { profile, attempts, examples } = file as Record<string, unknown>;
  const writes: LearnWrite[] = [];
  const result: LearnImport = { writes, attempts: 0, examples: 0 };
  if (
    typeof profile === "string" &&
    profile.trim() &&
    !tables.setting.get(PROFILE_SETTING)?.text.trim()
  ) {
    writes.push({ kind: "setting", value: { id: PROFILE_SETTING, text: profile } });
  }
  for (const value of Array.isArray(attempts) ? attempts : []) {
    if (!isLearnRecord("attempt", value) || tables.attempt.has(value.id)) continue;
    writes.push({ kind: "attempt", value });
    result.attempts += 1;
  }
  for (const value of Array.isArray(examples) ? examples : []) {
    if (!isLearnRecord("example", value) || tables.example.has(value.id)) continue;
    writes.push({ kind: "example", value });
    result.examples += 1;
  }
  return result;
}
