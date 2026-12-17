import { directWebhook } from "../../../../lib/board/webhook";
import { boardService } from "../../../../lib/board/service";
import { sync } from "../../../../lib/board/sync";
import { agentProfile, selfHostedBoard, usesBoardServiceAuth, verifyBoardWorker } from "../../../../lib/local-board";
import { channel } from "../../../../lib/project";

export const maxDuration = 300;

async function handle(request: Request): Promise<Response> {
  if (!usesBoardServiceAuth()) return boardService.fetch(request);
  const path = new URL(request.url).pathname;
  if (request.method === "POST" && /^\/api\/board\/webhooks\/(?:github|slack)$/u.test(path)) {
    if (!Object.hasOwn(sync, path.slice("/api/board/webhooks/".length))) return new Response(null, { status: 404 });
    const webhook = await directWebhook(request);
    return webhook instanceof Response ? webhook : boardService.fetch(webhook);
  }
  const credential = request.headers.get("authorization")?.match(/^Bearer (.+)$/iu)?.[1];
  if (!verifyBoardWorker(credential ?? null)) return new Response("Unauthorized", { status: 401 });
  if (!selfHostedBoard) return boardService.fetch(request);
  const headers = new Headers(request.headers);
  headers.set("x-board-can", `${channel()}/=read,post,react,label`);
  headers.set("x-board-profile", agentProfile);
  const forwarded = new Request(request.url, {
    method: request.method,
    headers,
    signal: request.signal,
    ...(request.body && { body: request.body, duplex: "half" }),
  });
  return boardService.fetch(forwarded);
}

export const GET = handle;
export const POST = handle;
