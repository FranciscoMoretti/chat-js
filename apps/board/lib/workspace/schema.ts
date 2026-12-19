import { boolean, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "../db/auth-schema";

export const invitation = pgTable("BoardInvitation", {
  email: text("email").primaryKey(),
  granted: boolean("granted").notNull(),
  changedAt: timestamp("changedAt", { withTimezone: true })
    .defaultNow()
    .notNull(),
  changedBy: text("changedBy")
    .notNull()
    .references(() => user.id),
});

export const preferences = pgTable("BoardPreferences", {
  userId: text("userId")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  mentions: boolean("mentions").default(true).notNull(),
  replies: boolean("replies").default(true).notNull(),
  tasks: boolean("tasks").default(true).notNull(),
});
