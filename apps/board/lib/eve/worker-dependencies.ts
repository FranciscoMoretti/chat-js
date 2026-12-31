import { threadConnection } from "../local-board";
import { connectAgent } from "./worker-host";
import { threadPath } from "../../chatjs/shared/board/thread-protocol";
import { checkDatabase } from "@/lib/db/health";

export const workerChannel = connectAgent
  ? {
      origin: () => threadConnection().origin,
      configuration:
        "Set EVE_INTERNAL_ORIGIN to the separate worker and use a dedicated BOARD_WORKER_SECRET (at least 32 characters) with demo mode off.",
      async check(signal: AbortSignal) {
        const { origin, secret } = threadConnection();
        const ready = await fetch(new URL(`${threadPath}/ready`, origin), {
          method: "POST",
          headers: { authorization: `Bearer ${secret}` },
          signal,
          redirect: "error",
          cache: "no-store",
        });
        if (ready.status !== 204) {
          throw new Error("Board channel unavailable.");
        }
      },
    }
  : null;

let pending: Promise<void> | undefined;

const checkBoard = async (signal: AbortSignal): Promise<void> => {
  pending ??= (async () => {
    const { boardService } = await import("@/lib/board/service");
    const response = await boardService.request("/channels?limit=1", {
      signal,
    });
    if (!response.ok) {
      throw new Error("Board unavailable");
    }
    const page: unknown = await response.json();
    if (
      page === null ||
      typeof page !== "object" ||
      !("channels" in page) ||
      !Array.isArray(page.channels)
    ) {
      throw new Error("Invalid Board channels response");
    }
  })().finally(() => {
    pending = undefined;
  });
  await pending;
};

export const workerDependencies: Record<
  "database" | "board",
  (signal: AbortSignal) => Promise<void>
> = {
  database: checkDatabase,
  board: checkBoard,
};
