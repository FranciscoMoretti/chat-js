import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";

import { getDb } from "./db/client";
import { boardAccounts } from "./account-schema";

interface Account {
  id: string;
  name: string;
  image?: string | null;
}

const newHandle = (account: Account): string => {
  const name =
    account.name
      .normalize("NFKD")
      .toLowerCase()
      .replaceAll(/\p{M}/gu, "")
      .replaceAll(/[^a-z0-9]+/gu, "-")
      .replaceAll(/^-|-$/gu, "")
      .slice(0, 13)
      .replace(/-$/u, "") || "member";
  const key = createHash("sha256")
    .update(account.id)
    .digest("hex")
    .slice(0, 16);
  return `m-${name}-${key}`;
};

export const boardAccount = async (account: Account) => {
  const find = async () => {
    const rows = await getDb()
      .select({ handle: boardAccounts.handle })
      .from(boardAccounts)
      .where(eq(boardAccounts.userId, account.id));
    return rows.at(0);
  };
  let identity = await find();
  if (!identity) {
    await getDb()
      .insert(boardAccounts)
      .values({ userId: account.id, handle: newHandle(account) })
      // Concurrent first requests can conflict on either the user ID or its derived handle.
      .onConflictDoNothing();
    identity = await find();
    if (!identity) {
      throw new Error("Could not bind the Board account.");
    }
  }
  const image =
    account.image !== undefined &&
    account.image !== null &&
    account.image !== ""
      ? URL.parse(account.image)
      : null;
  const avatar = image?.protocol === "https:" ? image.href : undefined;
  return { handle: identity.handle, name: account.name, avatar };
};
