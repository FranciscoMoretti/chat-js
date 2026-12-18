import { factory } from "../../../../lib/board/factory";
import {
  selfHostedBoard,
  verifyBoardWorker,
} from "../../../../lib/local-board";
import { channel } from "../../../../lib/project";

export const maxDuration = 300;

const handle = (request: Request): Promise<Response> | Response => {
  if (!selfHostedBoard) {
    return factory.fetch(request);
  }
  const path = new URL(request.url).pathname;
  if (
    request.method === "POST" &&
    /^\/api\/board\/webhooks\/(?:github|slack)$/u.test(path)
  ) {
    return factory.fetch(request);
  }
  const credential = request.headers
    .get("authorization")
    ?.match(/^Bearer (?<token>.+)$/iu)?.groups?.token;
  if (!verifyBoardWorker(credential ?? null)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const headers = new Headers(request.headers);
  headers.set("x-board-can", `${channel()}/=read,post,react,label`);
  headers.delete("x-board-profile");
  const forwarded = new Request(request.url, {
    method: request.method,
    headers,
    signal: request.signal,
    ...(request.body && { body: request.body, duplex: "half" }),
  });
  return factory.fetch(forwarded);
};

export const GET = handle;
export const POST = handle;
