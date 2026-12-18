import { factory } from "@/integrations/factory/lib/board/factory";
import { boardAccount } from "@/integrations/factory/lib/board-account";
import { boardMembership } from "@/integrations/factory/lib/board-membership";
import {
  boardOriginResponse,
  boardWriteOriginMatches,
} from "@/integrations/factory/lib/board-origin";
import { channel } from "@/integrations/factory/lib/project";
import { auth } from "@/lib/auth";

export const maxDuration = 300;

const apiPrefix = "/api/factory-board";
const prefix = `${channel()}/`;
const scoped = factory.as(null, {
  can: { [prefix]: ["read", "post", "react", "label"] },
});
const attachmentPath = /^\/attachments\/[a-zA-Z0-9_-]+$/u;
const inlineMedia =
  /^(?:image\/(?:avif|gif|jpeg|png|webp)|video\/(?:mp4|webm)|text\/plain)(?:;|$)/iu;
const reads = /^(?:\/(?:me|channels|threads|tasks|events)|\/messages\/\d+)$/u;
const writes =
  /^(?:\/(?:channels|messages|tasks|schedules|attachments)|\/messages\/\d+\/(?:edit|delete|reactions)|\/tasks\/\d+\/(?:claim|release|complete|cancel|reopen|unblock)|\/attachments\/uploads(?:\/[a-zA-Z0-9_-]+)?)$/u;
const sharedHeaders = {
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
};
const error = (status: number, code: string, message: string) =>
  Response.json(
    { error: { code, message } },
    { status, headers: sharedHeaders }
  );

const limitedBody = async (request: Request, limit: number) => {
  if (Number(request.headers.get("content-length") ?? 0) > limit) {
    return null;
  }
  if (!request.body) {
    return new Uint8Array();
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      // oxlint-disable-next-line no-await-in-loop -- Read the stream one chunk at a time to enforce the byte limit.
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      bytes += value.byteLength;
      if (bytes > limit) {
        // oxlint-disable-next-line no-await-in-loop -- Cancel the oversized stream before releasing its reader.
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
};

const boardResponseHeaders = (incoming: Headers, attachment: boolean) => {
  const responseHeaders = new Headers(sharedHeaders);
  for (const key of [
    "content-type",
    "content-disposition",
    "accept-ranges",
    "content-range",
  ]) {
    const value = incoming.get(key);
    if (value !== null) {
      responseHeaders.set(key, value);
    }
  }
  if (attachment) {
    responseHeaders.set("content-security-policy", "sandbox");
    if (!inlineMedia.test(responseHeaders.get("content-type") ?? "")) {
      responseHeaders.set("content-type", "application/octet-stream");
      if (
        responseHeaders.get("content-disposition")?.startsWith("attachment") !==
        true
      ) {
        responseHeaders.set("content-disposition", "attachment");
      }
    }
  }
  return responseHeaders;
};

const checkOrigin = (
  request: Request,
  url: URL,
  {
    reading,
    attachment,
    eventStream,
  }: { reading: boolean; attachment: boolean; eventStream: boolean }
) => {
  const site = request.headers.get("sec-fetch-site");
  if (
    (site !== null && site !== "" && site !== "same-origin") ||
    (!attachment &&
      !eventStream &&
      request.headers.get("x-factory-board") !== "1") ||
    (!reading && !boardWriteOriginMatches(request.headers))
  ) {
    return error(403, "forbidden", "Open the Board from this app.");
  }
  return boardOriginResponse(url, request.headers);
};
const boardRequestHeaders = (request: Request) => {
  const headers: Record<string, string> = {};
  for (const key of [
    "accept",
    "content-type",
    "x-board-filename",
    "range",
    "last-event-id",
  ]) {
    const value = request.headers.get(key);
    if (value !== null) {
      headers[key] = value;
    }
  }
  return headers;
};

const handle = async (request: Request): Promise<Response> => {
  const url = new URL(request.url);
  const path = url.pathname.slice(apiPrefix.length);
  const reading = request.method === "GET";
  const attachment = reading && attachmentPath.test(path);
  const eventStream = reading && path === "/events";
  if (reading ? !attachment && !reads.test(path) : !writes.test(path)) {
    return error(404, "not_found", "This Board operation is unavailable.");
  }
  const blocked = checkOrigin(request, url, {
    reading,
    attachment,
    eventStream,
  });
  if (blocked) {
    return blocked;
  }
  const session = await auth.api.getSession({
    headers: request.headers,
    query: { disableCookieCache: true },
  });
  if (!session?.user) {
    return error(401, "unauthorized", "Sign in to open Board.");
  }

  if (!boardMembership(session.user)) {
    return error(
      403,
      "forbidden",
      "This account has not been invited to the Board."
    );
  }
  const account = await boardAccount(session.user);
  const profile =
    account.avatar === undefined
      ? account.handle
      : { name: account.handle, avatar: account.avatar };
  if (path === "/channels" && reading) {
    url.searchParams.set("prefix", prefix);
  }
  if (eventStream && !url.searchParams.has("channel")) {
    url.searchParams.set("channel", prefix);
  }
  const body = reading
    ? undefined
    : await limitedBody(
        request,
        path === "/attachments" ? 4 * 1024 * 1024 : 1024 * 1024
      );
  if (body === null) {
    return error(413, "too_large", "This Board request is too large.");
  }
  try {
    const result = await scoped.request(path + url.search, {
      as: profile,
      body,
      headers: boardRequestHeaders(request),
      method: request.method,
      signal: request.signal,
    });
    const responseHeaders = boardResponseHeaders(
      result.headers,
      attachment && result.ok
    );
    return new Response(result.body, {
      status: result.status,
      headers: responseHeaders,
    });
  } catch {
    return error(502, "unreachable", "Board could not answer this request.");
  }
};

export const GET = handle;
export const POST = handle;
