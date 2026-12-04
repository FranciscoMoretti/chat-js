import { idle, session, turns } from "eve/events";
import type { SessionView } from "eve/events";

export const followEveConversation = (view: SessionView): boolean =>
  // A newly opened branch can report an idle tail before its first delivery.
  // Keep following it so the selected version can switch without a reload.
  !idle(view) || (session(view).status !== "ended" && turns(view).length === 0);
