import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { invitation } from "./schema";
import { boardMembership, emailKey } from "./policy";
import { boardOriginResponse, boardWriteOriginMatches } from "./origin";

export const workspaceRole = async (account: {
  email: string;
  emailVerified: boolean;
}) => {
  if (!account.emailVerified) {
    return null;
  }
  const [decision] = await db
    .select({ granted: invitation.granted })
    .from(invitation)
    .where(eq(invitation.email, emailKey(account.email)));
  return boardMembership(account, process.env, decision?.granted);
};

const denied = (status: number, message: string) =>
  Response.json(
    { error: { code: status === 401 ? "unauthorized" : "forbidden", message } },
    { status, headers: { "cache-control": "private, no-store" } }
  );

// All Board-owned endpoints check the session and the current invitation.
// A signed-in browser does not retain access after the owner revokes it.
export const authorizeBoard = async (request: Request) => {
  const site = request.headers.get("sec-fetch-site");
  if (
    (site !== null && site !== "same-origin") ||
    (request.method !== "GET" && !boardWriteOriginMatches(request.headers))
  ) {
    return denied(403, "Open the Board from this app.");
  }
  const blocked = boardOriginResponse(new URL(request.url), request.headers);
  if (blocked) {
    return blocked;
  }
  const session = await auth.api.getSession({
    headers: request.headers,
    query: { disableCookieCache: true },
  });
  if (!session?.user) {
    return denied(401, "Sign in to open Board.");
  }
  const role = await workspaceRole(session.user);
  if (!role) {
    return denied(403, "This account has not been invited to the Board.");
  }
  return { user: session.user, role };
};

export type BoardAccess = Exclude<
  Awaited<ReturnType<typeof authorizeBoard>>,
  Response
>;
