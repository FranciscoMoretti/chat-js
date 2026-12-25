import { defineHook } from "eve/hooks";
import type { HookEvent, HookContext } from "eve/hooks";
import { receiptImages } from "./image-receipt";
import { resolveAccountBranch } from "@/lib/eve/account-branch";
import { isAccountSession } from "@/lib/eve/session-identity";
import { saveImages } from "./queries";

const scopeTimeout = 10_000;

const indexImages = async (
  { data }: HookEvent<"call.progress" | "call.settled">,
  { session }: Pick<HookContext, "session">
) => {
  if (session.parent !== undefined || !isAccountSession(session)) {
    return;
  }
  const images = receiptImages(data.output);
  if (images.length === 0) {
    return;
  }
  const scope = await resolveAccountBranch(
    session,
    AbortSignal.timeout(scopeTimeout)
  );
  await saveImages({ ...scope, sessionId: session.id }, data.callId, images);
};

export default defineHook({
  events: { "call.progress": indexImages, "call.settled": indexImages },
});
