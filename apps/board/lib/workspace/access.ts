import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db/client";
import { allowBoardWrite } from "./rate-limit";
import { invitation } from "./schema";
import { boardMembership, emailKey } from "./policy";
import { boardOriginResponse, boardOriginMatches } from "./origin";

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

const codes = { 401: "unauthorized", 403: "forbidden", 429: "rate_limited" };

const denied = (status: keyof typeof codes, message: string) =>
  Response.json(
    { error: { code: codes[status], message } },
    { status, headers: { "cache-control": "private, no-store" } }
  );

const currentMember = async (request: Request) => {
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

// All Board-owned endpoints check the session and the current invitation.
// A signed-in browser does not retain access after the owner revokes it.
export const authorizeBoard = async (
  request: Request,
  action: "change" | "upload" = "change"
) => {
  const site = request.headers.get("sec-fetch-site");
  if (
    (site !== null && site !== "same-origin") ||
    ((request.method !== "GET" || request.headers.has("origin")) &&
      !boardOriginMatches(request.headers))
  ) {
    return denied(403, "Open the Board from this app.");
  }
  const blocked = boardOriginResponse(new URL(request.url), request.headers);
  if (blocked) {
    return blocked;
  }
  const member = await currentMember(request);
  if (member instanceof Response) {
    return member;
  }
  if (
    request.method !== "GET" &&
    !(await allowBoardWrite(db.$client, member.user.id, action))
  ) {
    const response = denied(429, "Too many requests. Try again in a minute.");
    response.headers.set("retry-after", "60");
    return response;
  }
  // A slow body or model call can outlive a session or an invitation. Check
  // again without consuming a second write allowance.
  const revalidate = async () => {
    const current = await currentMember(request);
    if (current instanceof Response) {
      return current;
    }
    return current.user.id === member.user.id && current.role === member.role
      ? null
      : denied(403, "The signed-in account has changed.");
  };
  return { ...member, revalidate };
};

export type BoardAccess = Exclude<
  Awaited<ReturnType<typeof authorizeBoard>>,
  Response
>;
