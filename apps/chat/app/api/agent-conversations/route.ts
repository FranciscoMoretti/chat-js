import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import { env } from "@/lib/env";
import { createConversationInput } from "@/lib/conversations/contracts";
import { scheduleCreationEffects } from "@/lib/conversations/creation-effects";
import { startConversation } from "@/lib/conversations/start-conversation";
import { resolveEvePrincipal } from "@/lib/eve/principal";
import { sameOrigin } from "@/lib/eve/request-policy";

export const POST = async (
  request: ReadonlyNativeSurface<Request>
): Promise<Response> => {
  const principal = await resolveEvePrincipal(request.headers);
  if (!principal) {
    return new Response(null, { status: 401 });
  }
  if (!sameOrigin(request, new URL(env.APP_URL ?? request.url).origin)) {
    return new Response(null, { status: 403 });
  }
  const input = createConversationInput.safeParse(
    await request.json().catch(() => null)
  );
  if (!input.success) {
    return Response.json(
      { error: "Enter a message between 1 and 16,000 characters." },
      { status: 400 }
    );
  }
  const { response, outcome } = await startConversation(
    principal.ownerId,
    input.data
  );
  scheduleCreationEffects(principal.ownerId, input.data, [outcome]);
  return response;
};
