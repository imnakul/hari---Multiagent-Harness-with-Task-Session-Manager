import { Cron } from "croner";
import { errorMessage, RunnerError } from "../errors.js";

/** Plans are meant for ordinary personal use, so a schedule cannot fire more often than this. */
const MIN_GAP_MS = 5 * 60_000;
const RUNS_CHECKED = 12;
const MAX_COUNTED = 1_000;

function parse(expression: string, timezone: string): Cron {
  return new Cron(expression, { timezone, paused: true, mode: "5-part" });
}

/** Rejects bad expressions, unknown time zones and schedules that never run or run too often. */
export function assertValidCron(expression: string, timezone: string, now: Date): void {
  let runs: Date[];
  try {
    runs = parse(expression, timezone).nextRuns(RUNS_CHECKED, now);
  } catch (error) {
    throw new RunnerError("invalid_request", `This schedule is not valid: ${errorMessage(error)}`, { cause: error });
  }
  if (runs.length === 0) throw new RunnerError("invalid_request", "This schedule never runs.");
  const tooClose = runs.some((run, index) => {
    const previous = runs[index - 1];
    return previous !== undefined && run.getTime() - previous.getTime() < MIN_GAP_MS;
  });
  if (tooClose) throw new RunnerError("invalid_request", "A schedule can run at most once every 5 minutes.");
}

export function nextRun(expression: string, timezone: string, after: Date): number | null {
  return parse(expression, timezone).nextRun(after)?.getTime() ?? null;
}

/** The newest run time up to `now`, and how many older ones were passed over since `firstDue`. */
export function latestDueRun(expression: string, timezone: string, firstDue: number, now: number): { runAt: number; passedOver: number } {
  const cron = parse(expression, timezone);
  const newest = cron.previousRuns(1, new Date(now + 1_000)).find((run) => run.getTime() <= now);
  const runAt = Math.max(firstDue, newest?.getTime() ?? firstDue);
  let passedOver = 0;
  let cursor = firstDue;
  while (cursor < runAt && passedOver < MAX_COUNTED) {
    passedOver += 1;
    const next = cron.nextRun(new Date(cursor))?.getTime();
    if (next === undefined) break;
    cursor = next;
  }
  return { runAt, passedOver };
}
