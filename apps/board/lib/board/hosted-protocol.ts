import type { Board } from "@vercel/board";
import { extractBearerToken, verifyOidc } from "eve/channels/auth";
import { z } from "zod";
import { getDb } from "../db/client";
import { workspaceGrant } from "./permissions";
import {
  managedBoard,
  nativeAgentBoardUrl,
  nativeAgentProtocolPath,
} from "../workspace/native-agents";
import { ORIGIN, ownToken } from "./identity";
import { managedMatches } from "./managed-matches";
import { nativeAgentProtocol } from "./native-agent-protocol";

const runtime = z.object({
  iss: z.string().regex(/^https:\/\/oidc\.vercel\.com(?:\/[\w-]+)?$/u),
  sub: z.string().min(1),
  project_id: z.string().min(1),
  deployment_id: z.string().min(1),
  environment: z.string().min(1),
});

// The Board SDK exchanges its runtime token for our exact URL. Take
// verification requirements from the server's own identity, never the caller.
export const deploymentPolicy = (own: string, audience: string) => {
  const identity = runtime.parse(
    JSON.parse(Buffer.from(own.split(".")[1] ?? "", "base64url").toString())
  );
  return {
    issuer: identity.iss,
    audiences: [audience],
    subjects: [identity.sub],
    claims: {
      project_id: [identity.project_id],
      deployment_id: [identity.deployment_id],
      environment: [identity.environment],
    },
  };
};

export const hostedProtocol = async (request: Request, service: Board) => {
  const url = new URL(request.url);
  const path = url.pathname.slice(nativeAgentProtocolPath.length);
  const audience = nativeAgentBoardUrl();
  if (process.env.VERCEL !== "1" || (process.env.VERCEL_URL ?? "") === "") {
    return new Response(null, { status: 404 });
  }
  if (!path && request.method === "GET") {
    return Response.json({ audience });
  }
  const token = extractBearerToken(request.headers.get("authorization"));
  const own = token === null ? null : await ownToken();
  const identity =
    own === null
      ? null
      : await verifyOidc(token, deploymentPolicy(own, audience));
  if (identity?.ok !== true) {
    return new Response(null, { status: 401 });
  }
  const scoped = await nativeAgentProtocol(request);
  if (scoped instanceof Response) {
    return scoped;
  }
  if (managedBoard() && path.startsWith("/watchers/")) {
    return await managedMatches(getDb().$client, ORIGIN, path, scoped);
  }
  if (
    !/^\/(?:me|messages|tasks|channels|threads|events|typing|attachments|schedules)(?:\/[\w-]+)*$/u.test(
      path
    )
  ) {
    return new Response(null, { status: 404 });
  }
  const profile = scoped.headers.get("x-board-profile");
  // The deployment may only look up its own identity and read thread roots.
  const grant = workspaceGrant();
  const client = service.as(profile, {
    can: {
      [grant.path]: profile === null ? ["read"] : grant.permissions,
    },
  });
  const headers: Record<string, string> = {};
  for (const key of [
    "content-type",
    "x-board-filename",
    "range",
    "accept",
    "idempotency-key",
  ]) {
    const value = scoped.headers.get(key);
    if (value !== null) {
      headers[key] = value;
    }
  }
  return await client.request(path + url.search, {
    method: scoped.method,
    signal: scoped.signal,
    headers,
    body: scoped.body ? new Uint8Array(await scoped.arrayBuffer()) : undefined,
  });
};
