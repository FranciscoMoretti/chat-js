import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";

import { db } from "../../../lib/db/client";
import { factoryBoardAccount } from "./account-schema";

type Account = { id: string; name: string; image?: string | null };

function newHandle(account: Account): string {
  const name = account.name.normalize("NFKD").toLowerCase()
    .replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-|-$/gu, "").slice(0, 13).replace(/-$/u, "") || "member";
  const key = createHash("sha256").update(account.id).digest("hex").slice(0, 16);
  return `m-${name}-${key}`;
}

export async function boardAccount(account: Account) {
  const find = async () => (await db.select({ handle: factoryBoardAccount.handle })
    .from(factoryBoardAccount).where(eq(factoryBoardAccount.userId, account.id)))[0];
  let identity = await find();
  if (!identity) {
    await db.insert(factoryBoardAccount)
      .values({ userId: account.id, handle: newHandle(account) })
      // Concurrent first requests can conflict on either the user ID or its derived handle.
      .onConflictDoNothing();
    identity = await find();
    if (!identity) throw new Error("Could not bind the Board account.");
  }
  const image = account.image ? URL.parse(account.image) : null;
  const avatar = image?.protocol === "https:" ? image.href : undefined;
  return { handle: identity.handle, name: account.name, avatar };
}
