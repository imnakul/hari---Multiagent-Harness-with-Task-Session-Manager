export type LogFields = Record<string, string | number | boolean | null | undefined>;

/** Never pass prompts, answers or tokens to a logger. */
export type Logger = {
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
};

function write(level: string, message: string, fields: LogFields = {}): void {
  const details = Object.entries(fields)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(" ");
  process.stderr.write(`${new Date().toISOString()} ${level} ${message}${details ? ` ${details}` : ""}\n`);
}

export const consoleLogger: Logger = {
  info: (message, fields) => { write("info", message, fields); },
  warn: (message, fields) => { write("warn", message, fields); },
};

export const silentLogger: Logger = { info: () => undefined, warn: () => undefined };
