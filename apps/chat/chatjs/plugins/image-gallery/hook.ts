import { defineHook } from "eve/hooks";
import type { HookEvent, HookContext } from "eve/hooks";
import { receiptImages } from "./image-receipt";
import { sendAccountActivity } from "@/lib/eve/activity";
import { isAccountSession } from "@/lib/eve/session-identity";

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
  await sendAccountActivity(
    session,
    "image-gallery",
    { callId: data.callId, images },
    AbortSignal.timeout(scopeTimeout)
  );
};

export default defineHook({
  events: { "call.progress": indexImages, "call.settled": indexImages },
});
