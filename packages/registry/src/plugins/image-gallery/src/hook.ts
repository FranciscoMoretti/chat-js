import { defineHook } from "eve/hooks";
import type { HookEvent, HookContext } from "eve/hooks";
import { z } from "zod";
import { imageArtifactsSchema } from "@/chatjs/integrations/artifacts/images";
import { resolveEveConversationScope } from "@/lib/eve/conversation-scope";
import { isAccountSession } from "@/lib/eve/session-identity";
import { saveImages } from "./queries";

const receipt = z.object({
  kind: z.literal("chatjs.tool-result"),
  status: z.literal("success"),
  version: z.literal(1),
  output: z.object({ imageArtifacts: imageArtifactsSchema }),
});
const scopeTimeout = 10_000;

const indexImages = async (
  { data }: HookEvent<"call.progress" | "call.settled">,
  { session }: Pick<HookContext, "session">
) => {
  if (session.parent !== undefined || !isAccountSession(session)) {
    return;
  }
  const parsed = receipt.safeParse(data.output);
  if (!parsed.success || parsed.data.output.imageArtifacts.length === 0) {
    return;
  }
  const scope = await resolveEveConversationScope(
    session.auth.initiator?.principalId,
    session.id,
    AbortSignal.timeout(scopeTimeout),
    session.auth.initiator?.attributes.chatjsReservationId
  );
  await saveImages(
    scope.ownerId,
    scope.branchId,
    data.callId,
    parsed.data.output.imageArtifacts
  );
};

export default defineHook({
  events: { "call.progress": indexImages, "call.settled": indexImages },
});
