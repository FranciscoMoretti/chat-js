import { boardService } from "../board/service";
import { boardAccount } from "../board-account";
import {
  agentProfile,
  boardPrincipalId,
  usesBoardServiceAuth,
} from "../local-board";
import { channel } from "../project";
import type { BoardAccess } from "./access";

const prefix = `${channel()}/`;
const scoped = boardService.as(null, {
  can: { [prefix]: ["read", "post", "react", "label"] },
});

export const boardPrincipal = async () => {
  if (usesBoardServiceAuth()) {
    return boardPrincipalId;
  }
  const identity = await scoped.me();
  return identity.principal;
};

export const memberActor = async (member: BoardAccess) => {
  const [principal, account] = await Promise.all([
    boardPrincipal(),
    boardAccount(member.user),
  ]);
  return `${principal}+${account.handle}`;
};

export const agentActor = async () =>
  `${await boardPrincipal()}+${agentProfile}`;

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
  if (init.method !== undefined && init.method !== "GET") {
    const denied = await member.revalidate();
    if (denied) {
      return denied;
    }
  }
  const account = await boardAccount(member.user);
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
  if (!usesBoardServiceAuth()) {
    const body =
      init.body === undefined || init.body === null
        ? undefined
        : new Uint8Array(await new Response(init.body).arrayBuffer());
    return await scoped.request(path, {
      as: { name: account.handle, avatar: account.avatar },
      headers: Object.fromEntries(headers),
      method: init.method,
      signal: init.signal ?? undefined,
      body,
    });
  }
  const token = process.env.BOARD_SECRET;
  if (token === undefined || token === "") {
    throw new Error("The Board service is not configured.");
  }
  headers.set("authorization", `Bearer ${token}`);
  headers.set("x-board-can", `${prefix}=read,post,react,label`);
  headers.set(
    "x-board-profile",
    account.avatar === undefined
      ? account.handle
      : `${account.handle}; avatar=${JSON.stringify(account.avatar)}`
  );
  const url = new URL(`/api/board${path}`, process.env.APP_URL);
  return await boardService.fetch(
    new Request(url, {
      method: init.method,
      body: init.body,
      signal: init.signal,
      headers,
    })
  );
};
