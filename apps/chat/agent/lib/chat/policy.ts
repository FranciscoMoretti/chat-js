import type { DynamicModelContext } from "eve";
import { defineState } from "eve/context";
import { z } from "zod";
import { callChatApp } from "../../../lib/eve/call-chat-app";
import { assertToolConfigured } from "../../../lib/eve/tool-configuration";
import {
  accountOwner,
  currentAccountOwner,
} from "../../../lib/eve/session-identity";
import { eveTurnTool } from "../../../lib/eve/turn-tools";

const response = z.strictObject({
  modelId: z.string().min(1).max(200),
  instructions: z.string().min(1),
  metered: z.boolean(),
  storageReady: z.boolean(),
});

const selection = defineState<{
  sessionId: string;
  turnId: string | null;
  retained: string | null;
  selectedTool: string | null;
  policy: z.infer<typeof response>;
} | null>("chatjs.turn-policy", () => null);

// EVE scopes memos to a single dynamic definition. Share the result with
// the instructions entry through session state, never across conversations.
export const accountPolicy = async (context: DynamicModelContext) => {
  const { session } = context;
  if (accountOwner(session) === null) {
    throw new Error("Missing Chat session identity.");
  }
  const turnId = context.turn?.id ?? null;
  const previous = selection.get();
  const current = previous?.sessionId === session.id ? previous : null;
  const requested = session.auth.current?.attributes.modelId;
  if (requested !== undefined && typeof requested !== "string") {
    throw new Error("Invalid Chat model selection.");
  }
  const selectedTool = eveTurnTool.get();
  // A cached configuration check never grants a child or a background
  // turn permission to publish into an account.
  const forCaller = (policy: Readonly<z.infer<typeof response>>) => {
    const storageReady =
      policy.storageReady && currentAccountOwner(session) !== null;
    if (selectedTool !== null) {
      assertToolConfigured(selectedTool, storageReady);
    }
    return { ...policy, storageReady };
  };
  if (
    current?.turnId === turnId &&
    selectedTool === current.selectedTool &&
    (requested === undefined || requested === current.policy.modelId)
  ) {
    return forCaller(current.policy);
  }
  const policy = await context.memo(
    [turnId, requested ?? null, selectedTool],
    async ({ abortSignal }) => {
      const input = {
        requested,
        retained: current?.retained ?? undefined,
        selectedTool,
      };
      return response.parse(await callChatApp("policy", input, abortSignal));
    }
  );
  if (requested !== undefined && policy.modelId !== requested) {
    throw new Error("Chat returned a different model than requested.");
  }
  selection.update(() => ({
    sessionId: session.id,
    turnId,
    retained: requested ?? current?.retained ?? null,
    selectedTool,
    policy,
  }));
  return forCaller(policy);
};
