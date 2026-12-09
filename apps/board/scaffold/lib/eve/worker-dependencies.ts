import { checkDatabase } from "@/lib/db/health";

let pending: Promise<void> | undefined;

const checkBoard = (signal: AbortSignal): Promise<void> => {
  pending ??= (async () => {
    const { factory } = await import("@/integrations/factory/app/api/board/[[...path]]/factory");
    const response = await factory.request("/channels?limit=1", { signal });
    if (!response.ok) throw new Error("Board unavailable");
    const page: unknown = await response.json();
    if (!page || typeof page !== "object" || !("channels" in page) || !Array.isArray(page.channels)) {
      throw new Error("Invalid Board channels response");
    }
  })().finally(() => { pending = undefined; });
  return pending;
};

export const workerDependencies: Record<"database" | "board", (signal: AbortSignal) => Promise<void>> = {
  database: checkDatabase,
  board: checkBoard,
};
