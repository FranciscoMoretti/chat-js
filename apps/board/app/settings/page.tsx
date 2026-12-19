import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ChevronLeft } from "@/components/app-icons";
import { auth } from "@/lib/auth";
import { config } from "@/lib/config";
import { workspaceRole } from "@/lib/workspace/access";
import { workspaceSettings } from "@/lib/workspace/settings";
import { workerDependencies } from "@/lib/eve/worker-dependencies";
import { checkReadiness } from "@/lib/readiness";
import { checkWorker } from "@/lib/eve/health";
import { sync } from "@/lib/board/sync";
import { BoardPlugins } from "@/components/board/plugins";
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

const Settings = async () => {
  const session = await auth.api.getSession({
    headers: await headers(),
    query: { disableCookieCache: true },
  });
  const role = session && (await workspaceRole(session.user));
  if (!session || !role) {
    redirect("/");
  }
  return (
    <>
      <p className="text-muted-foreground text-sm">
        All members can read and post in every workspace channel. Hiding a
        channel changes only your sidebar. Inbox, follows and scheduled messages
        are personal. Owners manage membership and shared channel details.{" "}
        <Link href="/board/schedules?show=all" className="underline">
          View scheduled message history
        </Link>
      </p>
      <BoardPlugins>
        <WorkspaceForm initial={await workspaceSettings(session.user, role)} />
      </BoardPlugins>
      {role === "owner" && (
        <Suspense fallback={<p>Checking workspace health…</p>}>
          <OwnerHealth />
        </Suspense>
      )}
    </>
  );
};

export default function SettingsPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-8 px-5 py-8 sm:py-14">
      <Link
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
        href="/"
      >
        <ChevronLeft className="size-4" /> {config.appName}
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">
        Workspace settings
      </h1>
      <Suspense
        fallback={
          <p className="text-muted-foreground text-sm">Loading settings…</p>
        }
      >
        <Settings />
      </Suspense>
    </main>
  );
}
