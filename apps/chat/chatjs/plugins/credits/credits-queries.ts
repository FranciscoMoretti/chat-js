import { eq } from "drizzle-orm";

import { getDb } from "@/lib/db/client";
import { userCredit } from "./database/tables";

const NO_CREDITS = 0;
const FIRST_CREDIT_ROW_INDEX = 0;
const SINGLE_CREDIT_ROW_LIMIT = 1;

const ensureUserCreditRow = async (userId: string): Promise<void> => {
  await getDb().insert(userCredit).values({ userId }).onConflictDoNothing();
};
/**
 * Get user's current credit balance (in cents).
 * @param {string} userId - User whose balance is read; a missing credit row is created with the database defaults.
 * @returns {Promise<number>} Stored balance in cents, or zero if the retry still has no balance; database failures reject.
 */
const getBalanceCents = async (userId: string): Promise<number> => {
  let rows = await getDb()
    .select({ balanceCents: userCredit.balanceCents })
    .from(userCredit)
    .where(eq(userCredit.userId, userId))
    .limit(SINGLE_CREDIT_ROW_LIMIT);

  if (rows.length === NO_CREDITS) {
    await ensureUserCreditRow(userId);
    rows = await getDb()
      .select({ balanceCents: userCredit.balanceCents })
      .from(userCredit)
      .where(eq(userCredit.userId, userId))
      .limit(SINGLE_CREDIT_ROW_LIMIT);
  }

  return rows[FIRST_CREDIT_ROW_INDEX]?.balanceCents ?? NO_CREDITS;
};

export { getBalanceCents };
