import { z } from "zod";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import type { SingleCreation } from "./creation-contract";
import { conversationBinding } from "./contracts";
import { createEveConversationOperation } from "../eve/create-conversation-operation";

const rejection = z.object({
  code: z.string().optional(),
  creationRejected: z.literal(true),
  error: z.string(),
});

const failureCode = z.object({ code: z.string() });

const creationOutcome = (status: number, body: unknown) => {
  if (status >= 200 && status < 300) {
    const binding = conversationBinding.safeParse(body);
    if (binding.success) {
      return {
        state: "bound",
        branchId: binding.data.id,
        sessionId: binding.data.sessionId,
      } as const;
    }
  }
  // Only explicit pre-dispatch backpressure is safe to advance automatically.
  const code = failureCode.safeParse(body).data?.code;
  if (
    (status === 409 && code === "workspace_busy") ||
    (status === 503 && code === "creation_recovery_unavailable")
  ) {
    return { state: "waiting" } as const;
  }
  if (status === 400 || status === 404) {
    const failure = rejection.safeParse(body);
    if (failure.success) {
      return {
        state: "rejected",
        error: failure.data.error,
        ...(failure.data.code !== undefined && { code: failure.data.code }),
      } as const;
    }
  }
  return { state: "unresolved" } as const;
};

// The HTTP route forwards the original response. Other callers only need the
// admission outcome and never interpret transport codes themselves.
export const startConversation = async (
  ownerId: string,
  input: ReadonlyNativeSurface<SingleCreation>
) => {
  const response = await createEveConversationOperation(ownerId, input);
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null);
  return { response, outcome: creationOutcome(response.status, body) };
};
