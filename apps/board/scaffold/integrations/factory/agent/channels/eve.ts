import { vercelOidc, type AuthFn } from "eve/channels/auth";
import { factoryPrincipal, verifyBoardWorker } from "../../lib/local-board";

const boardService: AuthFn = (request) => {
  const auth = request.headers.get("authorization");
  if (!auth?.startsWith("Bearer ") || !verifyBoardWorker(auth.slice(7))) return null;
  return { principalId: factoryPrincipal, principalType: "service", authenticator: "factory-board", attributes: {} };
};
import { defaultEveAuth, eveChannel } from "eve/channels/eve";
import { threadFrom } from "../lib/board";

// Where the board's watcher reaches the agent. A message that lands during a turn steers it (eve's
// default), so a burst of replies costs no extra turns.
export default eveChannel({
  auth: [vercelOidc(), boardService],
  // The thread a wake-up names is kept on the session, where the agent's tools read it.
  onMessage(ctx) {
    const auth = defaultEveAuth(ctx);
    const thread = threadFrom(ctx.eve.clientContext);
    return { auth: auth && thread ? { ...auth, attributes: { ...auth.attributes, boardThread: thread } } : auth, clientContext: [] };
  },
});
