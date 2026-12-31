import {
  boolean,
  uuid,
  uniqueIndex,
  integer,
  index,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { user } from "../db/auth-schema";

export const invitation = pgTable("BoardInvitation", {
  email: text("email").primaryKey(),
  granted: boolean("granted").notNull(),
  cleanupPending: boolean("cleanupPending").default(false).notNull(),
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

// One durable, opaque namespace per owner. Existing BoardInvitation rows
// continue to govern only the original deployment Board.
export const workspaces = pgTable("BoardWorkspace", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: text("ownerId")
    .notNull()
    .unique()
    .references(() => user.id),
  name: text("name").notNull(),
  slug: text("slug").unique().notNull(),
  logo: text("logo"),
  metadata: text("metadata"),
  createdAt: timestamp("createdAt", { withTimezone: true })
    .defaultNow()
    .notNull(),
  demo: boolean("demo").notNull().default(false),
  initialized: boolean("initialized").notNull().default(false),
});

// Better Auth Organizations stores account-bound memberships separately from pending invitations.
export const member = pgTable(
  "member",
  {
    id: text("id").primaryKey(),
    organizationId: uuid("organizationId")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("userId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("member_organization_user").on(
      table.organizationId,
      table.userId
    ),
    index("member_user").on(table.userId),
  ]
);

export const organizationInvitation = pgTable(
  "invitation",
  {
    id: text("id").primaryKey(),
    organizationId: uuid("organizationId")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role"),
    status: text("status").notNull(),
    inviterId: text("inviterId")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("invitation_workspace_email").on(table.organizationId, table.email),
  ]
);

export const agentBudget = pgTable("BoardAgentBudget", {
  key: text("key").primaryKey(),
  window: timestamp("window", { withTimezone: true }).notNull(),
  used: integer("used").notNull(),
});

export const boardAgents = pgTable(
  "BoardAgent",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspace: text("workspace").notNull(),
    createdBy: text("createdBy").references(() => user.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    handle: text("handle").notNull(),
    instructions: text("instructions").notNull(),
    sharedWith: text("sharedWith").array().notNull().default([]),
    model: text("model"),
    paused: boolean("paused").default(false).notNull(),
    deleted: boolean("deleted").default(false).notNull(),
    revision: integer("revision").default(1).notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("board_agent_workspace").on(table.workspace),
    uniqueIndex("board_agent_handle").on(table.workspace, table.handle),
  ]
);
