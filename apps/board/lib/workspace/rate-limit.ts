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
