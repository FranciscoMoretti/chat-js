import { pgSchema, pgTable, primaryKey, text } from "drizzle-orm/pg-core";

import { user } from "../../../lib/db/schema";

// Drizzle creates the namespace. Board owns the tables and their migrations.
export const factoryBoardSchema = pgSchema("factory_board");

export const factoryBoardAccount = pgTable("FactoryBoardAccount", {
  userId: text("userId").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  handle: text("handle").notNull().unique(),
});

export const factoryWakeReceipt = pgTable("FactoryWakeReceipt", {
  board: text("board").notNull(),
  thread: text("thread").notNull(),
  cursor: text("cursor").notNull(),
}, (table) => [primaryKey({ columns: [table.board, table.thread, table.cursor] })]);
