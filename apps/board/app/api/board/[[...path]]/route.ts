import { authenticateParticipant } from "../../../../lib/board/connections";
import { participantRequest } from "../../../../lib/board/participants";
import { hostedProtocol } from "../../../../lib/board/hosted-protocol";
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
import { allowParticipantWrite } from "../../../../lib/workspace/rate-limit";
import { getDb } from "../../../../lib/db/client";
import { channel } from "../../../../lib/project";

export const maxDuration = 300;

const webhookResponse = async (request: Request, path: string) => {
  if (
    !/^\/api\/board\/webhooks\/(?:github|slack)$/u.test(path) ||
    !Object.hasOwn(sync, path.slice("/api/board/webhooks/".length))
  ) {
    return new Response(null, { status: 404 });
  }
  const webhook = await directWebhook(request);
  return webhook instanceof Response
    ? webhook
    : await boardService.fetch(webhook);
};
const participantResponse = async (
  request: Request,
  credential: string | null
) => {
  const participant = await authenticateParticipant(credential);
  if (!participant) {
    return new Response("Unauthorized", { status: 401 });
  }
  const scoped = await participantRequest(request, participant);
  if (scoped instanceof Response) {
    return scoped;
  }
  if (
    scoped.method === "POST" &&
    !(await allowParticipantWrite(getDb().$client, participant.identity.id))
  ) {
    return new Response(null, { status: 429 });
  }
  return await boardService.fetch(scoped);
};
const handle = async (request: Request): Promise<Response> => {
  const path = new URL(request.url).pathname;
  if (!usesBoardServiceAuth()) {
    if (
      path === nativeAgentProtocolPath ||
      path.startsWith(`${nativeAgentProtocolPath}/`)
    ) {
      return await hostedProtocol(request, boardService);
    }
    return await boardService.fetch(request);
  }
  if (request.method === "POST" && path.startsWith("/api/board/webhooks/")) {
    return await webhookResponse(request, path);
  }
  const credential = request.headers
    .get("authorization")
    ?.match(/^Bearer (?<token>.+)$/iu)?.groups?.token;
  if (!verifyBoardWorker(credential ?? null)) {
    return await participantResponse(request, credential ?? null);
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
