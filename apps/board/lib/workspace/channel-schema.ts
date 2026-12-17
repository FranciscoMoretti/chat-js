import { pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { user } from "../db/auth-schema";

export const channelDetails = pgTable("BoardChannelDetails", {
  path: text("path").primaryKey(),
  name: text("name").notNull(),
  topic: text("topic").notNull(),
});

export const channelPreferences = pgTable(
  "BoardChannelPreferences",
  {
    path: text("path").notNull(),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    position: text("position", { enum: ["pinned", "hidden"] }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.path] })]
);
