import {
  boolean,
  index,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { ImageArtifact } from "@/chatjs/integrations/artifacts/images";
import { eveConversation } from "@/lib/db/schema";

export const imageGalleryEntry = pgTable(
  "ImageGalleryEntry",
  {
    id: serial("id").primaryKey(),
    branchId: uuid("branchId")
      .notNull()
      .references(() => eveConversation.id, { onDelete: "cascade" }),
    callId: text("callId").notNull(),
    artifactId: text("artifactId").notNull(),
    name: text("name").notNull(),
    source: jsonb("source").$type<ImageArtifact["source"]>().notNull(),
    favorite: boolean("favorite").notNull().default(false),
    createdAt: timestamp("createdAt", { withTimezone: true, mode: "string" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique().on(table.branchId, table.callId, table.artifactId),
    index().on(table.branchId),
  ]
);
