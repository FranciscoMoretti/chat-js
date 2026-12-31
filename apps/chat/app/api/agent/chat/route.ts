import { ensureWorkflowBackend } from "@/lib/db/workflow-backend";
import { getDb } from "@/lib/db/client";
import { sessionIdSchema } from "@/lib/eve/lifecycle/protocol";
import { retireEveSessionForDeletion } from "@/lib/eve/retire-session";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { chatCallbackAuthorization } from "@/lib/eve/chat-callback";
import { connectAgent } from "@/lib/eve/worker-host";
import {
  chatOperation,
  executeChatOperation,
} from "@/lib/eve/operations/execute";

const envelope = z.union([
  z.strictObject({ operation: chatOperation, input: z.unknown() }),
  z.strictObject({
    operation: z.literal("settle"),
    input: z.strictObject({
      ownerId: z.string().regex(/^\S+$/u),
      sessionId: sessionIdSchema,
    }),
  }),
]);
const workflowWorld = z.enum(["@workflow/world-postgres", "vercel"]);
let registeredWorld: string | undefined;
const headers = { "cache-control": "no-store" };

export const POST = async (request: Request): Promise<Response> => {
  if (!connectAgent) {
    return new Response(null, { status: 404 });
  }
  const credential = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(chatCallbackAuthorization());
  if (
    credential.length !== expected.length ||
    !timingSafeEqual(credential, expected)
  ) {
    return new Response(null, { status: 401, headers });
  }
  const body = envelope.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return new Response(null, { status: 400, headers });
  }
  try {
    const world = workflowWorld.parse(request.headers.get("x-chatjs-world"));
    if (registeredWorld !== world) {
      await ensureWorkflowBackend(getDb().$client, world);
      registeredWorld = world;
    }
    request.signal.throwIfAborted();
    if (body.data.operation === "settle") {
      const { ownerId, sessionId } = body.data.input;
      await retireEveSessionForDeletion(ownerId, sessionId);
      return Response.json(true, { headers });
    }
    const result = await executeChatOperation(
      body.data.operation,
      body.data.input,
      request.signal
    );
    return Response.json(result, { headers });
  } catch {
    // Keep deployment details, ownership information and payloads off the wire.
    return new Response(null, { status: 503, headers });
  }
};
