import {
  index,
  pgSchema,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

import { user } from "./db/schema";

// Drizzle creates the namespace. Board owns the tables and their migrations.
export const boardSchema = pgSchema("board_data");

export const boardAccounts = pgTable("BoardAccount", {
  userId: text("userId")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  handle: text("handle").notNull().unique(),
});

export const boardWakeReceipt = pgTable(
  "BoardWakeReceipt",
  {
    board: text("board").notNull(),
    thread: text("thread").notNull(),
    cursor: text("cursor").notNull(),
    sequence: serial("sequence").notNull(),
    post: text("post"),
    sessionId: text("sessionId"),
    deliveryId: text("deliveryId"),
    outcome: text("outcome").$type<"completed" | "cancelled" | "failed">(),
  },
  (table) => [
    primaryKey({ columns: [table.board, table.thread, table.cursor] }),
    index("board_thread_run").on(table.board, table.thread, table.sequence),
  ]
);

export const boardWakeLease = pgTable(
  "BoardWakeLease",
  {
    board: text("board").notNull(),
    thread: text("thread").notNull(),
    owner: text("owner").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.board, table.thread] })]
);
