import { local } from "@vercel/board/backend-local";
import { postgres } from "@vercel/board/backend-postgres";
import type { BlobStore } from "@vercel/board/backend-postgres";
import { vercelQueues } from "@vercel/board/backend-postgres/scheduler-vercel";

const databaseUrl = (): string => {
  const override = process.env.FACTORY_BOARD_DATABASE_URL?.trim();
  if (override !== undefined && override !== "") {
    return override;
  }
  const appDatabase = process.env.DATABASE_URL?.trim();
  if (appDatabase === undefined || appDatabase === "") {
    return "";
  }
  const url = new URL(appDatabase);
  const options = url.searchParams.get("options");
  url.searchParams.set(
    "options",
    [options, "-c search_path=factory_board"].filter(Boolean).join(" ")
  );
  return url.href;
};

export const createBoardBackend = (options: {
  backend: "managed" | "postgres";
  selfHosted: boolean;
  preview?: { dir: string; name: string };
  storage: BlobStore;
}) => {
  if (options.preview) {
    return {
      backend: local({ dir: options.preview.dir }),
      name: options.preview.name,
      scheduler: undefined,
    };
  }
  if (options.backend === "managed") {
    return {
      backend: undefined,
      name: process.env.VERCEL_ENV === "production" ? null : "factory-dev",
      scheduler: undefined,
    };
  }
  const scheduler =
    !options.selfHosted && process.env.VERCEL === "1"
      ? vercelQueues({ topic: "factory-board" })
      : undefined;
  return {
    backend: postgres({
      connectionString: databaseUrl(),
      blob: options.storage,
      scheduler,
      autoMigrate: true,
    }),
    name: null,
    scheduler,
  };
};
