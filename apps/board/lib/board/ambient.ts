import type { MessageView } from "@vercel/board";
import { threadId } from "../../chatjs/shared/board/thread-protocol.ts";
import { legacyId } from "../workspace/policy.ts";

// Grants live only on Board. They match a single root in a single workspace.
// A channel name, wildcard or message body cannot activate a thread.
export const ambientGranted = (
  workspace: string,
  thread: string,
  grants = process.env.BOARD_AMBIENT_THREADS
) =>
  threadId.safeParse(thread).success &&
  grants
    ?.split(",")
    .some((pair) => pair.trim() === `${workspace}:${thread}`) === true;

export const ambientMemberReply = (
  post: Pick<MessageView, "re" | "by" | "schedule" | "deleted" | "author">,
  principal: string,
  workspace = legacyId
) =>
  post.re !== null &&
  !post.deleted &&
  !post.schedule &&
  post.author?.kind !== "external" &&
  post.by.principal === principal &&
  post.by.profile?.startsWith("m-") === true &&
  post.by.actor === `${principal}+${post.by.profile}` &&
  ambientGranted(workspace, post.re);
