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
  await reserveUsage(sql, budgets);
};

// External principals have no user row. Use the shared atomic budget table,
// with separate keys so a participant cannot exhaust a member's allowance.
export const allowParticipantWrite = async (sql: Sql, principal: string) => {
  const rows = await sql`
    INSERT INTO "BoardAgentBudget" AS b ("key","window","used")
    VALUES (${`participant:write:${principal}`},date_trunc('minute',statement_timestamp()),1)
    ON CONFLICT ("key") DO UPDATE SET
      "window"=greatest(b."window",excluded."window"),
      used=CASE WHEN b."window"<excluded."window" THEN 1 ELSE b.used+1 END
    WHERE b."window"<excluded."window" OR b.used<${writesPerMinute}
    RETURNING 1`;
  return rows.length === 1;
};

export const reserveParticipantUsage = async (sql: Sql, actor: string) => {
  await reserveUsage(sql, [
    {
      key: `participant:minute:${actor}`,
      period: "minute",
      quantity: 1,
      max: 3,
    },
    { key: `participant:day:${actor}`, period: "day", quantity: 1, max: 25 },
    { key: "participant:total", period: "day", quantity: 1, max: 100 },
  ]);
};

// Unprompted answers use a separate allowance from explicit requests.
export const reserveAmbientUsage = async (
  sql: Sql,
  workspace: string,
  thread: string
) => {
  const key = `ambient:${workspace}:${thread}`;
  await reserveUsage(sql, [
    { key: `${key}:minute`, period: "minute", quantity: 1, max: 3 },
    { key: `${key}:day`, period: "day", quantity: 1, max: 25 },
    { key: "ambient:total", period: "day", quantity: 1, max: 100 },
  ]);
};

const reserveUsage = async (
  sql: Sql,
  budgets: { key: string; period: string; quantity: number; max: number }[]
) => {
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
        throw new Error("Board usage limit reached.");
      }
    }
  });
};
