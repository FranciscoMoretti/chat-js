import { resolveWorkflowWorld } from "./world-config";
import { getEveRuntimeEnvOptions } from "../env-runtime-options";
import { chatCallbackAuthorization, chatCallbackPath } from "./chat-callback";
import type { ChatOperation } from "./operations/execute";

const SETTLEMENT_TIMEOUT_MS = 120_000;
const CALLBACK_TIMEOUT_MS = 15_000;

export const callChatApp = async (
  operation: ChatOperation | "settle",
  input: unknown,
  signal?: AbortSignal
): Promise<unknown> => {
  signal?.throwIfAborted();
  const configured = process.env.CHAT_APP_ORIGIN;
  if (configured === undefined) {
    if (operation === "settle") {
      throw new Error("Missing Chat settlement endpoint.");
    }
    const { executeChatOperation } = await import("./operations/execute");
    return await executeChatOperation(operation, input, signal);
  }
  const target =
    getEveRuntimeEnvOptions().EVE_INTERNAL_ORIGIN.safeParse(configured);
  if (!target.success || !target.data) {
    throw new Error("Invalid CHAT_APP_ORIGIN.");
  }
  const timeout = AbortSignal.timeout(
    operation === "settle" ? SETTLEMENT_TIMEOUT_MS : CALLBACK_TIMEOUT_MS
  );
  const response = await fetch(new URL(chatCallbackPath, target.data), {
    method: "POST",
    headers: {
      authorization: chatCallbackAuthorization(),
      "x-chatjs-world": resolveWorkflowWorld(),
      "content-type": "application/json",
    },
    body: JSON.stringify({ operation, input }),
    cache: "no-store",
    redirect: "error",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (response.status !== 200) {
    throw new Error("Chat operation unavailable.");
  }
  return await response.json();
};
