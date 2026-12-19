import { createHash } from "node:crypto";
import { limitedBody } from "../workspace/body.ts";

// The provider adapter still verifies the original bytes and signature.
// Board keys GitHub lifecycle events by delivery ID. A redelivery with another
// unsigned delivery header must reach the same inbox entry.
export const directWebhook = async (request: Request) => {
  const github = new URL(request.url).pathname.endsWith("/github");
  const headers = new Headers(request.headers);
  if (!headers.has(github ? "x-hub-signature-256" : "x-slack-signature")) {
    return new Response(null, { status: 401 });
  }
  const body = await limitedBody(request, (github ? 25 : 1) * 1024 * 1024);
  if (!body) {
    return new Response(null, { status: 413 });
  }
  if (github) {
    headers.set(
      "x-github-delivery",
      createHash("sha256").update(body).digest("hex")
    );
  }
  return new Request(request.url, {
    method: "POST",
    headers,
    body,
    signal: request.signal,
  });
};
