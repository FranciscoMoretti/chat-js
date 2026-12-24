import type { ThreadView } from "@vercel/board";
import type { BoardAccess } from "./access";
import { agentActor, requestBoard } from "./board";

export const readBoardThread = async (member: BoardAccess, rootId: string) => {
  if (!/^(?:[1-9]\d*|msg_[a-zA-Z0-9_-]+)$/u.test(rootId)) {
    return new Response(null, { status: 400 });
  }
  const response = await requestBoard(member, `/messages/${rootId}`);
  if (!response.ok) {
    return new Response(null, { status: response.status });
  }
  // The authenticated SDK request above returns the pinned Board ThreadView wire format.
  // oxlint-disable-next-line typescript/no-unsafe-assignment
  const thread: ThreadView = await response.json();
  if (
    thread.message.id !== rootId ||
    thread.message.deleted ||
    thread.message.re !== null
  ) {
    return new Response(null, { status: 404 });
  }
  return { thread, agentActor: await agentActor(member.workspace.id) };
};
