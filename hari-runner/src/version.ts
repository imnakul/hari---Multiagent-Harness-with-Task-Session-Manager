import { readFileSync } from "node:fs";
import { z } from "zod";

/** Read from package.json, so there is one place to bump it. */
export const VERSION = z
  .object({ version: z.string() })
  .parse(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"))).version;
