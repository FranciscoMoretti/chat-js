import { acceptWorkspaceInvitation } from "./organizations";
import { connection } from "next/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAppSession } from "../auth";
import { claimWorkspaceHandle } from "./claim-handles";
import { boardAccount } from "../board-account";
import { initializeWorkspace } from "./initialize";
import { legacyId } from "./policy";
import { workspaceList } from "./membership";

export const pageWorkspace = async (
  selector: string | string[] | undefined
) => {
  // Session expiry and provisioning must only run for a live request.
  await connection();
  const session = await getAppSession({
    headers: await headers(),
    query: { disableCookieCache: true },
  });
  if (!session) {
    redirect("/login");
  }
  const account = session.user;
  if (
    typeof selector === "string" &&
    selector !== legacyId &&
    account.emailVerified
  ) {
    await acceptWorkspaceInvitation(selector, account.email, await headers());
  }
  const choices = await workspaceList(account);
  const personal = choices.find(
    (item) => item.id !== legacyId && item.role === "owner"
  );
  const legacy = choices.find((item) => item.id === legacyId);
  const active =
    selector === undefined
      ? (legacy ?? personal)
      : choices.find((item) => item.id === selector);
  if (active) {
    await claimWorkspaceHandle(active.id, account, await headers());
    await boardAccount(account);
    await initializeWorkspace(active.id);
  }
  return { active, personal, choices, account };
};
