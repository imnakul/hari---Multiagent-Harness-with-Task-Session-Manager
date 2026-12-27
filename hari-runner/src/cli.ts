#!/usr/bin/env node
// Node prints a warning about its built-in SQLite on every start. It is harmless noise for users.
const emitWarning = process.emitWarning.bind(process);
process.emitWarning = (warning: string | Error, ...rest: unknown[]): void => {
  if (String(warning).includes("SQLite is an experimental feature")) return;
  Reflect.apply(emitWarning, process, [warning, ...rest]);
};

const { main } = await import("./commands.js");
process.exitCode = await main(process.argv.slice(2));
export {};
