import { checkDatabase } from "@/lib/db/health";

let pending: Promise<void> | undefined;

const checkBoard = async (signal: AbortSignal): Promise<void> => {
  pending ??= (async () => {
    const { factory } =
      await import("@/integrations/factory/lib/board/factory");
    const response = await factory.request("/channels?limit=1", { signal });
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
