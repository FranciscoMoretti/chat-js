import { ExternalAgents } from "@/components/board/external-agents";
import { channel } from "@/lib/project";
import { usesBoardServiceAuth } from "@/lib/local-board";
import { listConnections } from "@/lib/board/connections";
import { pageWorkspace } from "@/lib/workspace/page";
import { NoAccess } from "@/components/board/no-access";
import Link from "next/link";

import { Suspense } from "react";
import { ChevronLeft } from "@/components/app-icons";

import { workspaceSettings } from "@/lib/workspace/settings";
import { workerDependencies } from "@/lib/eve/worker-dependencies";
import { checkReadiness } from "@/lib/readiness";
import { checkWorker } from "@/lib/eve/health";
import { sync } from "@/lib/board/sync";
import { BoardPlugins } from "@/providers/board-plugins";
import { BoardAgentSettings } from "@/integrations/board/slots";
import { nativeAgentsEnabled } from "@/lib/workspace/native-agents";
import { agentAudiences } from "@/lib/workspace/agent-audiences";
import { listAgentProfiles } from "@/lib/workspace/agent-profiles";
import { WorkspaceForm } from "./workspace-form";

const OwnerHealth = async () => {
  const checks = [
    [
      "Database",
      workerDependencies.database,
      "Check the database connection and migrations.",
    ],
    [
      "Board",
      workerDependencies.board,
      "Check the Board backend and workspace configuration.",
    ],
    [
      "Agent worker",
      checkWorker,
      "Check the worker process and workflow connection.",
    ],
  ] as const;
  const results = await Promise.all(
    checks.map(async ([name, check, help]) => ({
      name,
      help,
      ready: await checkReadiness(check, []),
    }))
  );
  const mirrors = Object.keys(sync);
  return (
    <section className="space-y-3 rounded-xl border p-4 text-sm">
      <h2 className="font-semibold">Workspace health</h2>
      {results.map(({ name, help, ready }) => (
        <div key={name}>
          <div className="flex justify-between gap-2">
            {name}
            <span
              className={ready ? "text-muted-foreground" : "text-destructive"}
            >
              {ready ? "Ready" : "Unavailable"}
            </span>
          </div>
          {!ready && <p className="text-muted-foreground">{help}</p>}
        </div>
      ))}
      <p>Configured mirrors · {mirrors.join(", ") || "None"}</p>
      <p className="text-muted-foreground">
        These checks do not run a model or send a message. To test delivery,
        create a Board-only task in{" "}
        <Link href="/board/tasks" className="underline">
          Tasks
        </Link>
        , then mention @agent in a Board-only reply and ask it to summarize the
        task. Check the run in the thread.
      </p>
    </section>
  );
};

interface Props {
  searchParams: Promise<{ workspace?: string | string[] }>;
}
const Settings = async ({ searchParams }: Props) => {
  const query = await searchParams;
  const { active, personal, account } = await pageWorkspace(query.workspace);
  if (!active) {
    return <NoAccess email={account.email} personal={personal?.id} />;
  }
  return (
    <>
      <Link
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
        href={{ pathname: "/board", query: { workspace: active.id } }}
      >
        <ChevronLeft className="size-4" /> {active.name}
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">
        Workspace settings
      </h1>
      <p className="text-muted-foreground text-sm">
        All members can read and post in every workspace channel. Hiding a
        channel changes only your sidebar. Inbox and follows are personal.
        Owners manage membership and shared channel details.{" "}
        {active.capabilities.scheduling && (
          <Link
            href={`/board/schedules?show=all&workspace=${active.id}`}
            className="underline"
          >
            View scheduled message history
          </Link>
        )}
      </p>
      <BoardPlugins>
        <WorkspaceForm initial={await workspaceSettings(account, active)} />
        {active.capabilities.watcher && active.role === "owner" && (
          <BoardAgentSettings
            available={nativeAgentsEnabled()}
            audiences={
              nativeAgentsEnabled() ? await agentAudiences(account) : []
            }
            initial={
              nativeAgentsEnabled()
                ? await listAgentProfiles(active.id, account.id)
                : []
            }
          />
        )}
      </BoardPlugins>
      {active.capabilities.integrations && active.role === "owner" && (
        <ExternalAgents
          initial={usesBoardServiceAuth() ? await listConnections() : null}
          prefix={channel()}
          previewBoard={process.env.VERCEL_ENV !== "production"}
        />
      )}
      {active.capabilities.integrations && active.role === "owner" && (
        <Suspense fallback={<p>Checking workspace health…</p>}>
          <OwnerHealth />
        </Suspense>
      )}
    </>
  );
};

export default function SettingsPage(props: Props) {
  return (
    <main className="mx-auto max-w-2xl space-y-8 px-5 py-8 sm:py-14">
      <Suspense
        fallback={
          <p className="text-muted-foreground text-sm">Loading settings…</p>
        }
      >
        <Settings {...props} />
      </Suspense>
    </main>
  );
}
