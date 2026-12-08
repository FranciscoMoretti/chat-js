import { defineState } from "eve/context";

type Destination = { turnId: string; thread: string; attached: boolean };
const destination = defineState<Destination | null>("factory.direct-reply", () => null);

export function markDirectReply(turnId: string, thread: string) {
  destination.update(old => old?.turnId === turnId ? old : { turnId, thread, attached: false });
}
export function directReply(turnId: string | undefined) {
  const value = destination.get();
  return value && value.turnId === turnId ? value : null;
}
export function recordAttachmentReply(turnId: string) {
  destination.update(old => old?.turnId === turnId ? { ...old, attached: true } : old);
}
