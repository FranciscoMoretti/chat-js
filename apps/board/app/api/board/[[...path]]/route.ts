import { directWebhook } from "../../../../lib/board/webhook";
import { boardService } from "../../../../lib/board/service";
import { sync } from "../../../../lib/board/sync";
import {
  agentProfile,
  selfHostedBoard,
  usesBoardServiceAuth,
  verifyBoardWorker,
} from "../../../../lib/local-board";
import {
  nativeAgentsEnabled,
  nativeAgentProtocolPath,
} from "../../../../lib/workspace/native-agents";
import { nativeAgentProtocol } from "../../../../lib/board/native-agent-protocol";
import { channel } from "../../../../lib/project";

export const maxDuration = 300;

const handle = async (request: Request): Promise<Response> => {
  if (!usesBoardServiceAuth()) {
    return await boardService.fetch(request);
  }
  const path = new URL(request.url).pathname;
  if (
    request.method === "POST" &&
    /^\/api\/board\/webhooks\/(?:github|slack)$/u.test(path)
  ) {
    if (!Object.hasOwn(sync, path.slice("/api/board/webhooks/".length))) {
      return new Response(null, { status: 404 });
    }
    const webhook = await directWebhook(request);
    return webhook instanceof Response
      ? webhook
      : await boardService.fetch(webhook);
  }
  const credential = request.headers
    .get("authorization")
    ?.match(/^Bearer (?<token>.+)$/iu)?.groups?.token;
  if (!verifyBoardWorker(credential ?? null)) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (path.startsWith(`${nativeAgentProtocolPath}/`)) {
    const forwarded = await nativeAgentProtocol(request);
    return forwarded instanceof Response
      ? forwarded
      : await boardService.fetch(forwarded);
  }
  if (!selfHostedBoard && !nativeAgentsEnabled()) {
    return await boardService.fetch(request);
  }
  if (
    !selfHostedBoard &&
    !/^\/api\/board\/(?:messages|tasks|channels|threads|me|events|typing|attachments|schedules)(?:\/|$)/u.test(
      path
    )
  ) {
    return await boardService.fetch(request);
  }
  const headers = new Headers(request.headers);
  headers.set("x-board-can", `${channel()}/=read,post,react,label`);
  if (selfHostedBoard) {
    headers.set("x-board-profile", agentProfile);
  }
  const forwarded = new Request(request.url, {
    method: request.method,
    headers,
    signal: request.signal,
    ...(request.body && { body: request.body, duplex: "half" }),
  });
  return await boardService.fetch(forwarded);
};

export const GET = handle;
export const POST = handle;
