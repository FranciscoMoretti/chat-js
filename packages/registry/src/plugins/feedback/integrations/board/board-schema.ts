import {
  boolean,
  integer,
  pgTable,
  primaryKey,
  text,
} from "drizzle-orm/pg-core";
import { user } from "@/lib/db/schema";

export const boardFeedback = pgTable(
  "BoardFeedback",
  {
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    rootId: text("rootId").notNull(),
    messageId: text("messageId").notNull(),
    revision: integer("revision").notNull(),
    isUpvoted: boolean("isUpvoted").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.rootId, table.messageId] }),
  ]
);
