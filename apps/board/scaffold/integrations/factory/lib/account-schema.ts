import { pgSchema, pgTable, text } from "drizzle-orm/pg-core";

import { user } from "../../../lib/db/account-schema";

// Drizzle creates the namespace. Board owns the tables and their migrations.
export const factoryBoardSchema = pgSchema("factory_board");

export const factoryBoardAccount = pgTable("FactoryBoardAccount", {
  userId: text("userId").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  handle: text("handle").notNull().unique(),
});
