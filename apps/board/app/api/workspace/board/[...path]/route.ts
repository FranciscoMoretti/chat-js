import { z } from "zod";
import type { BoardAccess } from "@/lib/workspace/access";
import { mayChangeBoardItem } from "@/lib/workspace/ownership";
import { workspaceEvents } from "@/lib/workspace/live-events";
import { changeChannel, describeChannels } from "@/lib/workspace/channels";
import { limitedBody } from "@/lib/workspace/body";
import { memberActor, requestBoard } from "@/lib/workspace/board";
import { workspaceDirectory } from "@/lib/workspace/directory";
import { authorizeBoard } from "@/lib/workspace/access";
import { channel } from "@/lib/project";

export const maxDuration = 300;

const apiPrefix = "/api/workspace/board";
const prefix = `${channel()}/`;
const attachmentPath = /^\/attachments\/[a-zA-Z0-9_-]+$/u;
const inlineMedia =
  /^(?:image\/(?:avif|gif|jpeg|png|webp)|video\/(?:mp4|webm)|text\/plain)(?:;|$)/iu;
const reads =
  /^(?:\/(?:me|me\/inbox(?:\/follows)?|members|channels|threads|tasks|events|schedules)|\/messages\/(?:\d+|msg_[a-zA-Z0-9_-]+))$/u;
const writes =
  /^(?:\/(?:me\/inbox(?:\/(?:read|remove|follow|unfollow|snooze))?|channel-settings|channels|messages|tasks|schedules|attachments)|\/messages\/(?:\d+|msg_[a-zA-Z0-9_-]+)\/(?:edit|delete|reactions|labels)|\/tasks\/(?:\d+|msg_[a-zA-Z0-9_-]+)\/(?:claim|renew|release|complete|cancel|fail|reopen|block|unblock|assign|needs)|\/schedules\/[a-zA-Z0-9_-]+\/cancel|\/attachments\/uploads(?:\/[a-zA-Z0-9_-]+)?)$/u;
const sharedHeaders = {
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
};
const error = (status: number, code: string, message: string) =>
  Response.json(
    { error: { code, message } },
    { status, headers: sharedHeaders }
  );

const validAssignment = async (body: Uint8Array) => {
  let input: unknown;
  try {
    input = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return false;
  }
  if (
    input === null ||
    typeof input !== "object" ||
    !("for" in input) ||
    input.for === null
  ) {
    return true;
  }
  const recipient = input.for;
  const directory = await workspaceDirectory();
  return directory.some(({ actor }) => actor === recipient);
};

const channelsPage = z.object({
  channels: z.array(z.looseObject({ path: z.string() })),
  cursor: z.string(),
  next: z.string().nullable(),
});

const forwardResponse = (
  request: Request,
  result: Response,
  attachment: boolean,
  eventStream: boolean
) => {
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
        responseHeaders.get("content-disposition")?.startsWith("attachment") !==
        true
      ) {
        responseHeaders.set("content-disposition", "attachment");
      }
    }
  }
  const stream =
    eventStream && result.ok && result.body
      ? workspaceEvents(request, result.body)
      : result.body;
  return new Response(stream, {
    status: result.status,
    headers: responseHeaders,
  });
};

const forwardRequest = async (
  request: Request,
  url: URL,
  path: string,
  member: BoardAccess,
  reading: boolean,
  attachment: boolean,
  eventStream: boolean
) => {
  if (path === "/channels" && reading) {
    url.searchParams.set("prefix", prefix);
  }
  if (path === "/events" && !url.searchParams.has("channel")) {
    url.searchParams.set("channel", prefix);
  }
  if (reading && path === "/schedules") {
    url.searchParams.set("by", await memberActor(member));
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
  if (
    body &&
    (path === "/tasks" || path.endsWith("/assign")) &&
    !(await validAssignment(body))
  ) {
    return error(400, "invalid_assignee", "Choose a current workspace member.");
  }
  try {
    if (!reading && !(await mayChangeBoardItem(member, path, request.signal))) {
      return error(
        403,
        "forbidden",
        "This Board item belongs to another member."
      );
    }
    const result = await requestBoard(member, path + url.search, {
      body,
      headers: request.headers,
      method: request.method,
      signal: request.signal,
    });
    if (path === "/channels" && reading && result.ok) {
      return Response.json(
        await describeChannels(member, channelsPage.parse(await result.json())),
        {
          headers: sharedHeaders,
        }
      );
    }
    return forwardResponse(request, result, attachment, eventStream);
  } catch {
    return error(502, "unreachable", "Board could not answer this request.");
  }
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
  if (
    !attachment &&
    !eventStream &&
    request.headers.get("x-chatjs-board") !== "1"
  ) {
    return error(403, "forbidden", "Open the Board from this app.");
  }
  const member = await authorizeBoard(
    request,
    path.startsWith("/attachments") ? "upload" : "change"
  );
  if (member instanceof Response) {
    return member;
  }
  if (path === "/channel-settings") {
    return await changeChannel(request, member);
  }
  if (path === "/members") {
    return Response.json(await workspaceDirectory(), {
      headers: sharedHeaders,
    });
  }
  return await forwardRequest(
    request,
    url,
    path,
    member,
    reading,
    attachment,
    eventStream
  );
};

export const GET = handle;
export const POST = handle;
