import { user } from "@/lib/db/schema";
import { pgTable, text } from "drizzle-orm/pg-core";

export const boardTitles = pgTable("BoardThreadTitle", {
  key: text("key").primaryKey(),
  userId: text("userId")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  output: text("output").array(),
});
