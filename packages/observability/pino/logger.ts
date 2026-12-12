import pino, { stdTimeFunctions } from "pino";

type ModuleLogger = Record<
  "debug" | "info" | "warn" | "error",
  (data: unknown, message?: string) => void
>;

// Structured stdout works in Next.js and Eve's bundled development runtime.
// Pino transports spawn a worker whose relative module path is not preserved
// in Eve's authored-module snapshots.
const logger = pino({
  base: { app: "chatjs" },
  level: process.env.NODE_ENV === "production" ? "info" : "debug",
  redact: {
    paths: [
      "password",
      "headers.authorization",
      "headers.cookie",
      "cookies",
      "token",
    ],
    remove: false,
  },
  timestamp: stdTimeFunctions.isoTime,
});

export const createModuleLogger = (moduleName: string): ModuleLogger =>
  logger.child({ module: moduleName });
