import type { Sql } from "postgres";

// Keep two rows per account at most, even when several web processes serve it.
// Use the database clock. A delayed statement cannot reset a newer minute.
const writesPerMinute = 120;
export const allowBoardWrite = async (
  sql: Sql,
  userId: string,
  action: "upload" | "change"
) => {
  const rows = await sql`
    INSERT INTO "BoardWriteWindow" AS budget ("userId", action, minute, used)
    VALUES (${userId}, ${action}, date_trunc('minute', statement_timestamp()), 1)
    ON CONFLICT ("userId", action) DO UPDATE SET
      minute = greatest(budget.minute, excluded.minute),
      used = CASE WHEN budget.minute < excluded.minute THEN 1 ELSE budget.used + 1 END
    WHERE budget.minute < excluded.minute OR budget.used < ${writesPerMinute}
    RETURNING 1
  `;
  return rows.length === 1;
};

// Reserve before each provider call, including retries. A failed call still
// consumes its reservation. No unlocked read/check/write across workers.
export const reserveDemoUsage = async (
  sql: Sql,
  userId: string,
  cents: number,
  limit: number
) => {
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    !Number.isSafeInteger(cents) ||
    cents < 1 ||
    cents > limit
  ) {
    throw new Error("Board demo spending is disabled.");
  }
  const budgets = [
    { key: `minute:${userId}`, period: "minute", quantity: 1, max: 3 },
    { key: `day:${userId}`, period: "day", quantity: 1, max: 25 },
    { key: "daily-cents", period: "day", quantity: cents, max: limit },
  ];
  await sql.begin(async (tx) => {
    for (const { key, period, quantity, max } of budgets) {
      // eslint-disable-next-line no-await-in-loop -- Lock in a consistent order within the transaction.
      const rows = await tx`
        INSERT INTO "BoardAgentBudget" AS b ("key","window","used")
        VALUES (${key},date_trunc(${period},statement_timestamp()),${quantity})
        ON CONFLICT ("key") DO UPDATE SET
          "window"=greatest(b."window",excluded."window"),
          used=CASE WHEN b."window"<excluded."window" THEN excluded.used ELSE b.used+excluded.used END
        WHERE b."window"<excluded."window" OR b.used+excluded.used<=${max}
        RETURNING 1`;
      if (!rows.length) {
        throw new Error("Board demo usage limit reached.");
      }
    }
  });
};
