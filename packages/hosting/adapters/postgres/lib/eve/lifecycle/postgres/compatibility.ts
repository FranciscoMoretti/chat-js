import type { ArrayParameter, Helper, PendingQuery, Row } from "postgres";

// Exact migration boundary of @workflow/world-postgres 5.9.0 and
// graphile-worker 0.16.6. New migrations require native acceptance and review of
// queue envelopes, ownership relationships, triggers, and deletion ordering.
const workflowMigrationBoundary = "1790985600000";
const graphileMigrationBoundary = 18;
const queueFenceCount = 1;
const queueTaskCount = 2;
const fencedTables = [
  "workflow_runs",
  "workflow_events",
  "workflow_event_slots",
  "workflow_steps",
  "workflow_hooks",
  "workflow_waits",
  "workflow_invocations",
  "workflow_snapshots",
  "workflow_start_hook_admissions",
  "workflow_run_delivery_leases",
  "workflow_lock_calls",
  "workflow_stream_chunks",
];

// Only lifecycle string/number values, string-list helpers and native array
// parameters may be interpolated. Preserve the original callable connection and
// native query/helper outputs; no fragments, custom parameters or pool state.
export interface PostgresLifecycleQuery {
  <Rows extends readonly (object | undefined)[] = Row[]>(
    template: Readonly<TemplateStringsArray>,
    ...parameters: readonly (
      | string
      | number
      | Helper<readonly string[], []>
      | ArrayParameter<string[]>
    )[]
  ): PendingQuery<Rows>;
  (values: readonly string[]): Helper<readonly string[], []>;
}

export const assertPostgresLifecycleCompatibility = async (
  connection: PostgresLifecycleQuery
): Promise<void> => {
  const [workflow] = await connection`
    select max(created_at)::text as boundary from workflow_drizzle.workflow_migrations
  `;
  const [graphile] = await connection`
    select max(id) as boundary from graphile_worker.migrations
  `;
  if (
    workflow?.boundary !== workflowMigrationBoundary ||
    graphile?.boundary !== graphileMigrationBoundary
  ) {
    throw new Error(
      "Unsupported workflow lifecycle schema version. Review provider compatibility before cleanup."
    );
  }
  const triggers = await connection`
    select c.relname from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where not t.tgisinternal and t.tgenabled in ('O', 'A')
      -- BEFORE ROW INSERT OR UPDATE, without a conditional WHEN or arguments.
      and t.tgtype = 23 and t.tgqual is null and t.tgnargs = 0
      and ((n.nspname = 'workflow' and c.relname in ${connection(fencedTables)}
        and t.tgname = 'eve_resource_fence' and t.tgattr = ''::int2vector
        and t.tgfoid = case c.relname
          when 'workflow_runs' then 'workflow.eve_guard_run()'::regprocedure
          when 'workflow_stream_chunks' then 'workflow.eve_guard_stream()'::regprocedure
          else 'workflow.eve_guard_run_payload()'::regprocedure end)
      or (n.nspname = 'graphile_worker' and c.relname = '_private_jobs'
        and t.tgname = 'eve_queue_fence'
        and t.tgfoid = 'workflow.eve_guard_queue()'::regprocedure
        and (select array_agg(a.attname::text order by a.attname)
          from pg_attribute a where a.attrelid = c.oid
          and a.attnum = any(t.tgattr)) = array['payload', 'task_id']))
  `;
  const tasks = await connection`
    select identifier from workflow.eve_queue_tasks where identifier in ('workflow_flows', 'workflow_flows_executor')
  `;
  if (
    triggers.length !== fencedTables.length + queueFenceCount ||
    tasks.length !== queueTaskCount
  ) {
    throw new Error(
      "Workflow lifecycle fences are missing or disabled, or their definitions are incompatible. Run eve:setup before cleanup."
    );
  }
};
