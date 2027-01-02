import {
  remoteStore,
  fetchLocalBoard,
  prefixFor,
  inProcess,
  privateCredential,
} from "./store";
import { workspacePermissions } from "../board/permissions";
import { boardAccount } from "../board-account";
import { agentProfile, boardPrincipalId } from "../local-board";

import { legacyId } from "./policy";
import { directPrefix } from "./direct";
import { nativeDirectEnabled } from "./native-agents";
import type { BoardAccess } from "./access";

const scoped = (id: string) => {
  const service = remoteStore(id);
  return service.as(null, {
    can: { [prefixFor(id)]: workspacePermissions },
  });
};

export const boardPrincipal = async (id: string) => {
  if (inProcess(id)) {
    return boardPrincipalId;
  }
  const client = scoped(id);
  const identity = await client.me();
  return identity.principal;
};

export const memberActor = async (member: BoardAccess) => {
  const [principal, account] = await Promise.all([
    boardPrincipal(member.workspace.id),
    boardAccount(member.user),
  ]);
  return `${principal}+${account.handle}`;
};

export const agentActor = async (id: string) =>
  `${await boardPrincipal(id)}+${agentProfile}`;

// All members act as profiles of one workspace principal. A local SDK handle's
// .as() instead creates a separate principal per user, preventing assignment.
// Use the authenticated SDK request handler in-process for local backends.
export const requestBoard = async (
  member: BoardAccess,
  path: string,
  init: RequestInit = {}
): Promise<Response> => {
  if (!/^\/[a-z0-9/_-]+(?:\?.*)?$/iu.test(path) || path.startsWith("//")) {
    throw new Error("Expected a Board API path.");
  }
  const account = await boardAccount(member.user);
  return await profileRequest(
    member.workspace.id,
    account,
    path,
    init,
    init.method !== undefined && init.method !== "GET"
      ? member.revalidate
      : undefined,
    member.workspace.id === legacyId && nativeDirectEnabled()
  );
};

export const profileRequest = async (
  id: string,
  account: { handle: string; avatar?: string },
  path: string,
  init: RequestInit = {},
  revalidate?: () => Promise<Response | null>,
  direct = false
) => {
  const prefix = prefixFor(id);
  const supplied = new Headers(init.headers);
  const headers = new Headers();
  for (const key of [
    "accept",
    "content-type",
    "x-board-filename",
    "range",
    "last-event-id",
  ]) {
    const value = supplied.get(key);
    if (value !== null) {
      headers.set(key, value);
    }
  }
  if (!inProcess(id)) {
    const body =
      init.body === undefined || init.body === null
        ? undefined
        : new Uint8Array(await new Response(init.body).arrayBuffer());
    const client = scoped(id);
    const denied = await revalidate?.();
    if (denied) {
      return denied;
    }
    return await client.request(path, {
      as: { name: account.handle, avatar: account.avatar },
      headers: Object.fromEntries(headers),
      method: init.method,
      signal: init.signal ?? undefined,
      body,
    });
  }
  const token = id === legacyId ? process.env.BOARD_SECRET : privateCredential;
  if (token === undefined || token === "") {
    throw new Error("The Board service is not configured.");
  }
  headers.set("authorization", `Bearer ${token}`);
  // Report the member's full conversation permissions from /me. The app
  // validates channel creation; Board denies task and schedule writes here.
  const directWrite =
    /^\/(?:me|channels|messages(?:\/[^/]+\/(?:edit|delete|reactions|typing))?)$/u.test(
      path.split("?")[0] ?? ""
    );
  const directCan = directWrite ? "read,post,react" : "read";
  headers.set(
    "x-board-can",
    `${prefix}=${workspacePermissions.join(",")}${direct ? `;${directPrefix}${account.handle}/=${directCan}` : ""}`
  );
  headers.set(
    "x-board-profile",
    account.avatar === undefined
      ? account.handle
      : `${account.handle}; avatar=${JSON.stringify(account.avatar)}`
  );
  const url = new URL(`/api/board${path}`, process.env.APP_URL);
  return await fetchLocalBoard(
    id,
    new Request(url, {
      method: init.method,
      body: init.body,
      signal: init.signal,
      headers,
    }),
    revalidate
  );
};
