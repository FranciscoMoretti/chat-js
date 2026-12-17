import { factory } from "../../../../lib/board/factory";
import { agentProfile, selfHostedBoard, usesBoardServiceAuth, verifyBoardWorker } from "../../../../lib/local-board";
import { channel } from "../../../../lib/project";

export const maxDuration = 300;

function handle(request: Request): Promise<Response> | Response {
  if (!usesBoardServiceAuth()) return factory.fetch(request);
  const path = new URL(request.url).pathname;
  if (request.method === "POST" && /^\/api\/board\/webhooks\/(?:github|slack)$/u.test(path)) {
    return factory.fetch(request);
  }
  const credential = request.headers.get("authorization")?.match(/^Bearer (.+)$/iu)?.[1];
  if (!verifyBoardWorker(credential ?? null)) return new Response("Unauthorized", { status: 401 });
  if (!selfHostedBoard) return factory.fetch(request);
  const headers = new Headers(request.headers);
  headers.set("x-board-can", `${channel()}/=read,post,react,label`);
  headers.set("x-board-profile", agentProfile);
  const forwarded = new Request(request.url, {
    method: request.method,
    headers,
    signal: request.signal,
    ...(request.body && { body: request.body, duplex: "half" }),
  });
  return factory.fetch(forwarded);
}

export const GET = handle;
export const POST = handle;
