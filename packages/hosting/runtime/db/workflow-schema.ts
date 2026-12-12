import { sql } from "drizzle-orm";
import { check, integer, pgTable, text } from "drizzle-orm/pg-core";

const WORKFLOW_BACKEND_SINGLETON_ID = 1;

/** One application database belongs to one durable workflow world. */
export const eveWorkflowBackend = pgTable(
  "EveWorkflowBackend",
  {
    id: integer("id").primaryKey().default(WORKFLOW_BACKEND_SINGLETON_ID),
    world: text("world").notNull(),
  },
  (table: { readonly id: unknown }) => [
    check("EveWorkflowBackend_singleton", sql`${table.id} = 1`),
  ]
);
