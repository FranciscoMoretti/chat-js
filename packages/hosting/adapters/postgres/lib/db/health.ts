import { sql } from "drizzle-orm";

import { getDb } from "./client";

const probe = async (): Promise<void> => {
  await getDb().execute(sql`select 1`);
};

let pending: Promise<void> | undefined;
export const checkDatabase = async (): Promise<void> => {
  // Share a pending probe and release it even if acquiring the client throws.
  pending ??= probe().finally(() => {
    pending = undefined;
  });
  await pending;
};
