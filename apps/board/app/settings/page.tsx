import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ChevronLeft } from "@/components/app-icons";
import { auth } from "@/lib/auth";
import { config } from "@/lib/config";
import { workspaceRole } from "@/lib/workspace/access";
import { workspaceSettings } from "@/lib/workspace/settings";
import { WorkspaceForm } from "./workspace-form";

const Settings = async () => {
  const session = await auth.api.getSession({
    headers: await headers(),
    query: { disableCookieCache: true },
  });
  const role = session && (await workspaceRole(session.user));
  if (!session || !role) {
    redirect("/");
  }
  return <WorkspaceForm initial={await workspaceSettings(session.user, role)} />;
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
      <h1 className="text-2xl font-semibold tracking-tight">Workspace settings</h1>
      <Suspense fallback={<p className="text-muted-foreground text-sm">Loading settings…</p>}>
        <Settings />
      </Suspense>
    </main>
  );
}
