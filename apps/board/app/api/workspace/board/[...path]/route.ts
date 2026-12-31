import { ambientGranted } from "@/lib/board/ambient";
import { connectAgent } from "@/lib/eve/worker-host";
import { nativeDirectEnabled } from "@/lib/workspace/native-agents";
import { directPrefix, isDirectChannel } from "@/lib/workspace/direct";
import { canAssign } from "@/lib/workspace/member";
import { bindMemberHandles } from "@/lib/workspace/mentions";
import { withMembershipLock } from "@/lib/workspace/membership-lock";
import { emailKey, legacyId } from "@/lib/workspace/policy";
import { after } from "next/server";
import type { MessageView } from "@vercel/board";
import { requestAnswer } from "@/lib/workspace/agent";
import { z } from "zod";
import type { BoardAccess } from "@/lib/workspace/access";
import { mayChangeBoardItem } from "@/lib/workspace/ownership";
import { workspaceEvents } from "@/lib/workspace/live-events";
import { changeChannel, describeChannels } from "@/lib/workspace/channels";
import { limitedBody } from "@/lib/workspace/body";
import { memberActor, requestBoard } from "@/lib/workspace/board";
import { workspaceDirectory } from "@/lib/workspace/directory";
import { authorizeBoard } from "@/lib/workspace/access";
import { prefixFor } from "@/lib/workspace/store";

export const maxDuration = 300;

const apiPrefix = "/api/workspace/board";

const attachmentPath = /^\/attachments\/[a-zA-Z0-9_-]+$/u;
const inlineMedia =
  /^(?:image\/(?:avif|gif|jpeg|png|webp)|video\/(?:mp4|webm)|text\/plain)(?:;|$)/iu;
const reads =
  /^(?:\/(?:me|me\/inbox(?:\/(?:follows|events))?|members|channels|threads|tasks|events|typing|schedules)|\/messages\/(?:\d+|msg_[a-zA-Z0-9_-]+))$/u;
const writes =
  /^(?:\/(?:me\/inbox(?:\/(?:read|remove|follow|unfollow|snooze))?|channel-settings|channels|messages|tasks|schedules|attachments)|\/messages\/(?:\d+|msg_[a-zA-Z0-9_-]+)\/(?:edit|delete|reactions|labels|typing)|\/tasks\/(?:\d+|msg_[a-zA-Z0-9_-]+)\/(?:claim|renew|release|complete|cancel|fail|reopen|block|unblock|assign|needs)|\/schedules\/[a-zA-Z0-9_-]+\/cancel|\/attachments\/uploads(?:\/[a-zA-Z0-9_-]+)?)$/u;
const sharedHeaders = {
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
};
const error = (status: number, code: string, message: string) =>
  Response.json(
    { error: { code, message } },
    { status, headers: sharedHeaders }
  );

const validAssignment = async (member: BoardAccess, body: Uint8Array) => {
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
  const directory = await workspaceDirectory(member);
  return directory.some(
    (person) =>
      person.actor === recipient &&
      canAssign(person, member.workspace.capabilities)
  );
};

// Manual @handles use the same workspace-bound IDs as picker selections.
const bindTypedMentions = async (
  member: BoardAccess,
  body: Uint8Array<ArrayBuffer>
) => {
  const raw = new TextDecoder().decode(body);
  if (!raw.includes("@")) {
    return body;
  }
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return body;
  }
  if (
    input === null ||
    typeof input !== "object" ||
    !("text" in input) ||
    typeof input.text !== "string"
  ) {
    return body;
  }
  const people = await workspaceDirectory(member);
  input.text = bindMemberHandles(input.text, people);
  return new TextEncoder().encode(JSON.stringify(input));
};

// Private conversations have no external mirror. Validate their destination
// at the same authenticated boundary used by shared Board posts.
const directPost = async (
  member: BoardAccess,
  body: Uint8Array<ArrayBuffer>,
  path: string
) => {
  if (member.workspace.id !== legacyId || !nativeDirectEnabled()) {
    return body;
  }
  let input: unknown;
  try {
    input = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return error(400, "invalid_message", "Choose a valid Board destination.");
  }
  const result = z.looseObject({}).safeParse(input);
  if (!result.success) {
    return error(400, "invalid_message", "Choose a valid Board destination.");
  }
  const { data } = result;
  const destination = path === "/channels" ? data.path : data.channel;
  let channel = typeof destination === "string" ? destination : undefined;
  if (path === "/messages" && channel === undefined) {
    // The workspace API addresses existing threads by their canonical Board ID.
    if (
      typeof data.re !== "string" ||
      !/^(?:[1-9]\d*|msg_[a-zA-Z0-9_-]+)$/u.test(data.re)
    ) {
      return error(400, "invalid_message", "Choose an existing Board thread.");
    }
    const thread = await requestBoard(member, `/messages/${data.re}`);
    if (!thread.ok) {
      return error(
        thread.status,
        "thread_unavailable",
        "This Board thread is unavailable."
      );
    }
    const { message } = z
      .object({ message: z.object({ channel: z.string() }) })
      .parse(await thread.json());
    ({ channel } = message);
  }
  if (channel === undefined || !channel.startsWith(directPrefix)) {
    return body;
  }
  const directory = await workspaceDirectory(member);
  if (!directory.some((agent) => agent.direct === channel)) {
    return error(
      403,
      "forbidden",
      "Choose an available agent in your workspace."
    );
  }
  if (path === "/channels") {
    return body;
  }
  if (
    data.attachments !== undefined &&
    (!Array.isArray(data.attachments) || data.attachments.length > 0)
  ) {
    return error(
      400,
      "private_attachments",
      "Direct messages support text only."
    );
  }
  return new TextEncoder().encode(JSON.stringify({ ...data, noSync: true }));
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

const scheduleReply = async (
  member: BoardAccess,
  path: string,
  reading: boolean,
  result: Response
) => {
  if (
    !member.workspace.capabilities.watcher &&
    path === "/messages" &&
    !reading &&
    result.ok
  ) {
    // The SDK assigned the post identity and author. Never dispatch client-supplied context.
    // oxlint-disable-next-line typescript/no-unsafe-assignment
    const { message }: { message: MessageView } = await result.clone().json();
    if (
      message.text.includes("@") ||
      (connectAgent &&
        message.re !== null &&
        ambientGranted(member.workspace.id, message.re))
    ) {
      after(async () => {
        await requestAnswer(member, message);
      });
    }
  }
};

const submit = async (
  member: BoardAccess,
  path: string,
  reading: boolean,
  forward: () => Promise<Response>
) =>
  path === "/schedules" && !reading
    ? await withMembershipLock(
        member.workspace.id,
        emailKey(member.user.email),
        forward
      )
    : await forward();

const typingLeaseSeconds = 6;
const typing = async (
  request: Request,
  member: BoardAccess,
  path: string,
  url: URL
) => {
  const { signal } = request;
  if (request.method === "POST") {
    // The SDK checks read and post permissions on the target thread. Never
    // pass drafts, arbitrary status text or a caller-selected lease.
    return await requestBoard(member, path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ lease: typingLeaseSeconds }),
      signal,
    });
  }
  const channel = url.searchParams.get("channel");
  const direct =
    member.workspace.id === legacyId &&
    nativeDirectEnabled() &&
    isDirectChannel(channel ?? undefined);
  if (
    channel === null ||
    (!direct && !channel.startsWith(prefixFor(member.workspace.id)))
  ) {
    return error(400, "invalid_channel", "Choose a workspace channel.");
  }
  const cursor = url.searchParams.get("after");
  const query = new URLSearchParams({ channel });
  if (cursor !== null && cursor !== "") {
    query.set("after", cursor);
    // Another reader can expire a lease between the SDK's snapshot and
    // its wake-up timer. Cap the next wait at half a lease while typing is visible.
    const active = url.searchParams.get("active") === "1";
    query.set("wait", active ? String(typingLeaseSeconds / 2) : "20");
  }
  const result = await requestBoard(member, `/typing?${query.toString()}`, {
    signal,
  });
  const denied = await member.revalidate();
  if (denied) {
    await result.body?.cancel();
    return denied;
  }
  return result;
};

const scopeRequestQuery = async (
  url: URL,
  path: string,
  member: BoardAccess,
  reading: boolean
) => {
  const prefix = prefixFor(member.workspace.id);
  url.searchParams.delete("workspace");
  const direct = member.workspace.id === legacyId && nativeDirectEnabled();
  if (path === "/channels" && reading && !direct) {
    url.searchParams.set("prefix", prefix);
  }
  if (path === "/events" && !direct && !url.searchParams.has("channel")) {
    url.searchParams.set("channel", prefix);
  }
  if (reading && path === "/schedules") {
    url.searchParams.set("by", await memberActor(member));
  }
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
  await scopeRequestQuery(url, path, member, reading);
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
    !(await validAssignment(member, body))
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
    const scopedBody =
      body && (path === "/messages" || path === "/channels")
        ? await directPost(member, body, path)
        : body;
    if (scopedBody instanceof Response) {
      return scopedBody;
    }
    const forward = async () =>
      await requestBoard(member, path + url.search, {
        body:
          scopedBody &&
          (path === "/messages" ||
            path.endsWith("/edit") ||
            path === "/tasks" ||
            path === "/schedules")
            ? await bindTypedMentions(member, scopedBody)
            : scopedBody,
        headers: request.headers,
        method: request.method,
        signal: request.signal,
      });
    const result = await submit(member, path, reading, forward);
    await scheduleReply(member, path, reading, result);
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
  const eventStream =
    reading && (path === "/events" || path === "/me/inbox/events");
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
  // The native scheduler cannot recheck an invitation at delivery time.
  if (
    path === "/schedules" &&
    !reading &&
    !member.workspace.capabilities.scheduling
  ) {
    return error(
      403,
      "forbidden",
      "Scheduling is unavailable in private workspaces."
    );
  }
  if (path.endsWith("/typing")) {
    try {
      return forwardResponse(
        request,
        await typing(request, member, path, url),
        false,
        false
      );
    } catch {
      return error(502, "unreachable", "Board typing is unavailable.");
    }
  }
  if (path === "/channel-settings") {
    return await changeChannel(request, member);
  }
  if (path === "/members") {
    return Response.json(await workspaceDirectory(member), {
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
