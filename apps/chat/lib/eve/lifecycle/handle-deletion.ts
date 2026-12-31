import { isNonEmptyString } from "@/lib/is-non-empty-string";
import { callChatApp } from "../call-chat-app";
import { matchesGatewayCredential } from "../gateway-auth";
import { deletionCommand } from "./protocol";
import { workerDeletionLifecycle } from "./worker";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";

const headers = { "cache-control": "no-store" };

export const handleWorkerDeletion = async (
  request: ReadonlyNativeSurface<Request>
): Promise<Response> => {
  const ownerId = request.headers.get("x-chatjs-owner");
  if (
    !isNonEmptyString(process.env.CHAT_APP_ORIGIN) ||
    !isNonEmptyString(ownerId) ||
    !matchesGatewayCredential(request)
  ) {
    return new Response(null, { status: 401, headers });
  }
  const parsed = deletionCommand.safeParse(
    await request.json().catch(() => null)
  );
  if (!parsed.success) {
    return new Response(null, { status: 400, headers });
  }
  const command = parsed.data;
  try {
    const lifecycle = workerDeletionLifecycle();
    if (command.stage === "check") {
      await lifecycle.check();
      return Response.json({ command }, { headers });
    }
    const { sessionId, stage } = command;
    const allowed = await callChatApp(
      "access",
      {
        ownerId,
        method: "GET",
        path: `/eve/v1/session/${sessionId}/stream`,
        deletion: true,
      },
      request.signal
    );
    if (allowed !== true) {
      return new Response(null, { status: 403, headers });
    }
    const settle = async () => {
      if (
        (await callChatApp(
          "settle",
          { ownerId, sessionId },
          request.signal
        )) !== true
      ) {
        throw new Error("Retirement incomplete.");
      }
    };
    if (stage === "retire") {
      await lifecycle.retire([sessionId], settle);
      return Response.json({ command }, { headers });
    }
    const resources = await lifecycle[stage](sessionId, settle);
    return Response.json({ command, resources }, { headers });
  } catch {
    return new Response(null, { status: 503, headers });
  }
};
