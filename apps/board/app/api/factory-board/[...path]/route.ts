import { requestBoard } from "@/lib/workspace/board";
import { workspaceDirectory } from "@/lib/workspace/directory";
import { authorizeBoard } from "@/lib/workspace/access";
import { channel } from "@/integrations/factory/lib/project";

export const maxDuration = 300;

const apiPrefix = "/api/factory-board";
const prefix = `${channel()}/`;
const attachmentPath = /^\/attachments\/[a-zA-Z0-9_-]+$/u;
const inlineMedia =
  /^(?:image\/(?:avif|gif|jpeg|png|webp)|video\/(?:mp4|webm)|text\/plain)(?:;|$)/iu;
const reads = /^(?:\/(?:me|me\/inbox|members|channels|threads|tasks|events|schedules)|\/messages\/\d+)$/u;
const writes =
  /^(?:\/(?:me\/inbox\/read|channels|messages|tasks|schedules|attachments)|\/messages\/\d+\/(?:edit|delete|reactions)|\/tasks\/\d+\/(?:claim|renew|release|complete|cancel|fail|reopen|block|unblock|assign|needs)|\/schedules\/[a-zA-Z0-9_-]+\/cancel|\/attachments\/uploads(?:\/[a-zA-Z0-9_-]+)?)$/u;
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
      const { value, done } = await reader.read();
      if (done) {
        break;
      }
      bytes += value.byteLength;
      if (bytes > limit) {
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

const validAssignment = async (body: Uint8Array) => {
  let input: unknown;
  try {
    input = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return false;
  }
  if (!input || typeof input !== "object" || !("for" in input) || input.for === null) {
    return true;
  }
  const recipient=input.for;
  const directory = await workspaceDirectory();
  return directory.some(({actor})=>actor===recipient);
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
  if (!attachment && !eventStream && request.headers.get("x-factory-board") !== "1") {
    return error(403, "forbidden", "Open the Board from this app.");
  }
  const member = await authorizeBoard(request);
  if (member instanceof Response) {
    return member;
  }
  if (path === "/members") {
    return Response.json(await workspaceDirectory(), { headers: sharedHeaders });
  }
  if (path === "/channels" && reading) {
    url.searchParams.set("prefix", prefix);
  }
  if (path === "/events" && !url.searchParams.has("channel")) {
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
  if (body && (path === "/tasks" || path.endsWith("/assign")) && !(await validAssignment(body))) {
    return error(400,"invalid_assignee","Choose a current workspace member.");
  }
  try {
    const result = await requestBoard(member, path + url.search, {
      body,
      headers: request.headers,
      method: request.method,
      signal: request.signal,
    });
    const responseHeaders = new Headers(sharedHeaders);
    for (const key of [
      "content-type",
      "content-disposition",
      "accept-ranges",
      "content-range",
    ]) {
      const value = result.headers.get(key);
      if (value !== null) {
        responseHeaders.set(key, value);
      }
    }
    if (attachment && result.ok) {
      responseHeaders.set("content-security-policy", "sandbox");
      if (!inlineMedia.test(responseHeaders.get("content-type") ?? "")) {
        responseHeaders.set("content-type", "application/octet-stream");
        if (
          !responseHeaders.get("content-disposition")?.startsWith("attachment")
        ) {
          responseHeaders.set("content-disposition", "attachment");
        }
      }
    }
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
