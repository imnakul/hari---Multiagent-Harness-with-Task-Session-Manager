import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import { ensureHome, initialise, runnerPaths } from "./config.js";
import { JobEngine } from "./jobs/engine.js";
import { JobStore } from "./jobs/store.js";
import { consoleLogger, type Logger } from "./logger.js";
import { createProviders } from "./providers/index.js";
import type { Provider } from "./providers/types.js";
import { createApp } from "./server/app.js";

export type RunnerOptions = {
  /** Folder for the config, token and jobs. Defaults to `~/.hari-runner`. */
  home?: string;
  /** Overrides the port in the config. `0` picks a free one. */
  port?: number;
  /** Replaces the built-in providers. */
  providers?: readonly Provider[];
  logger?: Logger;
};

export type Runner = {
  url: string;
  token: string;
  /** Call the engine directly, without HTTP. */
  engine: JobEngine;
  stop: () => Promise<void>;
};

/**
 * Start the job engine and its local HTTP API.
 * It only ever listens on 127.0.0.1, so nothing outside this computer can use your plan.
 */
export async function startRunner(options: RunnerOptions = {}): Promise<Runner> {
  const paths = runnerPaths(options.home);
  ensureHome(paths);
  const { config, token } = initialise(paths);
  const logger = options.logger ?? consoleLogger;
  const store = new JobStore(paths.database);
  const engine = new JobEngine({ store, config, logger, providers: options.providers ?? createProviders(config, paths.home) });
  const app = createApp({ engine, token, logger, allowedOrigins: config.allowedOrigins });

  const port = options.port ?? config.port;
  let server: ReturnType<typeof serve> | undefined;
  let address: AddressInfo;
  try {
    address = await new Promise<AddressInfo>((resolve, reject) => {
      server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port }, resolve);
      server.once("error", (error: Error) => {
        const inUse = "code" in error && error.code === "EADDRINUSE";
        reject(inUse ? new Error(`Port ${port} is already in use. Change "port" in ${paths.config}.`, { cause: error }) : error);
      });
    });
  } catch (error) {
    store.close();
    throw error;
  }
  engine.start();

  let stopped: Promise<void> | undefined;
  const stop = async (): Promise<void> => {
    await engine.stop();
    await new Promise<void>((resolve) => {
      if (server === undefined) { resolve(); return; }
      server.close(() => { resolve(); });
      if ("closeAllConnections" in server) server.closeAllConnections();
    });
    store.close();
  };
  return { url: `http://127.0.0.1:${address.port}`, token, engine, stop: () => (stopped ??= stop()) };
}
