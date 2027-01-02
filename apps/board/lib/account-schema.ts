import type { Destination } from "./dispatch-wake";
import {
  boolean,
  index,
  jsonb,
  pgSchema,
  pgTable,
  primaryKey,
  uniqueIndex,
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

// A public name is a durable reservation, never an access grant. It survives
// removal and rejoining, including in the original email-based workspace.
export const boardHandles = pgTable(
  "BoardHandle",
  {
    workspace: text("workspace").notNull(),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    handle: text("handle").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.workspace, table.userId] }),
    uniqueIndex("board_handle_workspace_name").on(
      table.workspace,
      table.handle
    ),
  ]
);

export const boardWakeReceipt = pgTable(
  "BoardWakeReceipt",
  {
    board: text("board").notNull(),
    thread: text("thread").notNull(),
    cursor: text("cursor").notNull(),
    sequence: serial("sequence").notNull(),
    post: text("post"),
    sessionId: text("sessionId"),
    routing: jsonb("routing").$type<{
      operation: string;
      address: string;
      destination?: Destination;
      participant?: string;
      memberProfile?: string;
      ambient?: true;
    }>(),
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

// A managed watcher holds its upstream match until EVE acknowledges it.
// The rendezvous row is scoped to one deployment, never an agent transcript.
export const boardNativeMatch = pgTable("BoardNativeMatch", {
  id: text("id").primaryKey(),
  deployment: text("deployment").notNull(),
  event: jsonb("event"),
  lease: text("lease"),
  expires: timestamp("expires", { withTimezone: true }).notNull(),
});

// Only the digest is retained. Each connection has a stable Board identity
// and grants access to one team channel. Task claims require a separate opt-in.
export const boardConnections = pgTable("BoardConnection", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  path: text("path").notNull(),
  digest: text("digest").notNull().unique(),
  tasks: boolean("tasks").notNull().default(false),
  createdBy: text("createdBy")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});
