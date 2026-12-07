import { setTimeout as delay } from "node:timers/promises";
import type { WatcherContext } from "@vercel/board";
import { byAgent, ORIGIN, ownToken } from "./identity.ts";
import { factoryPrincipal } from "../../lib/local-board.ts";

// All the board sees of the agent: its watcher hands over every message posted where it tails, and
// reactions to the agent's own messages. The agent reads the thread and decides what each needs.

/** One wake-up: the thread it's about, the event's cursor, and what to tell the agent. */
export type AgentMessage = { thread: string; key: string; text: string };

export type Deliver = (message: AgentMessage, signal: AbortSignal) => Promise<void>;

/** Who this deployment's own code writes as, read from the board once: the agent writes as it, under no profile. */
let principal: Promise<string> | undefined;
const own = (board: Pick<WatcherContext["board"], "me">) =>
  (principal ??= board.me().then((me) => me.principal)).catch((error: unknown) => {
    principal = undefined;
    throw error;
  });

export async function wakeAgent({ event, board }: WatcherContext, deliver: Deliver = deliverWake): Promise<void> {
  const message = event.message;
  if (!message) return;
  const thread = message.re ?? message.id;
  let text: string;
  if (event.type === "message.posted") {
    // Its own messages don't wake it, except the reminders it schedules for itself.
    if ((message.by.principal === factoryPrincipal || byAgent(message.by, await own(board))) && message.schedule === undefined) return;
    const summary = message.re ? `New message #${message.id} in board thread #${thread}.` : `New board thread #${thread}.`;
    text = `${summary} Read the thread with vb, and use vb reply for anything the team should see.\n\n${JSON.stringify({
      text: message.text.slice(0, 4_000),
    })}`;
  } else if (event.type === "reaction.added") {
    const me = await own(board);
    const authoredByFactory = message.by.principal === factoryPrincipal || byAgent(message.by, me);
    const selfReaction = event.payload.by.principal === factoryPrincipal || byAgent(event.payload.by, me);
    if (!authoredByFactory || selfReaction) return;
    text = `${event.actor?.name ?? "Someone"} reacted :${event.payload.emoji}: to your message #${message.id} in board thread #${thread}.`;
  } else return;
  await sendToAgent(board, { thread, key: event.cursor, text }, deliver);
}

/**
 * Delivers a message to the agent, trying 3 times, and says so in the thread if it never gets there.
 * Throwing instead would lose it quietly: the board retries a watcher a few times, then drops the event.
 */
const DELIVERY_MS = 235_000;

export async function sendToAgent(board: Pick<WatcherContext["board"], "reply">, message: AgentMessage, deliver: Deliver = deliverWake, retryMs = 5_000) {
  // Keep time for a Board write before the route's 300-second limit.
  const signal = AbortSignal.timeout(DELIVERY_MS);
  const deadline = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  let failure: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      if (attempt > 1) await delay(retryMs * (attempt - 1), undefined, { signal });
      signal.throwIfAborted();
      return await Promise.race([deliver(message, signal), deadline]);
    } catch (error) {
      failure = error;
      if (signal.aborted) break;
    }
  }
  console.error(`[factory] the agent couldn't start on board thread #${message.thread}:`, failure);
  const reason = (failure instanceof Error ? failure.message : String(failure)).split("\n")[0]!.slice(0, 200);
  await board.reply(message.thread, `The agent couldn't start: \`${reason}\`. Reply here to try again.`);
}

/** How long to wait, each time, for a session that just started to take its first message: about a second in all, usually. */
const READY_MS = [250, 500, 1_000, 2_000];
const deliverWake: Deliver = (message, signal) => send(message, fetch, ownToken, READY_MS, signal);

/**
 * Hands a wake-up to the thread's eve session, over eve's own channel on this deployment (/eve/v1),
 * as this deployment: its OIDC token says who's calling, and gets the call through Deployment
 * Protection, which trusts a project's calls to its own environment. eve keeps one session per `operationId`, so the thread's ID finds its session
 * or starts one, and it drops a delivery whose `idempotencyKey` it has seen, so a wake-up the board
 * delivers twice starts no second turn. Nothing here keeps a map of sessions. The board runs a
 * thread's events in order: two first wake-ups at the very same moment could each start a session.
 */
export async function send({ thread, key, text }: AgentMessage, request: typeof fetch = fetch, oidc: () => Promise<string | null> = ownToken, readyMs = READY_MS, signal = AbortSignal.timeout(DELIVERY_MS)): Promise<void> {
  const token = await oidc();
  const post = async (path: string, body: object) => {
    signal.throwIfAborted();
    const response = await request(`${ORIGIN}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}`, "x-vercel-trusted-oidc-idp-token": token } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
    });
    const answer = (await response.json().catch(() => null)) as { sessionId?: string; code?: string; error?: string } | null;
    return { status: response.status, ok: response.ok, ...answer };
  };
  const failed = (what: string, answer: { status: number; code?: string; error?: string }) =>
    new Error(`eve answered ${answer.status} to ${what}${answer.code ? ` (${answer.code})` : ""}${answer.error ? `: ${answer.error}` : ""}`);
  const open = async () => {
    const opened = await post("/eve/factory/v1/session", { operationId: `thread-${thread}` });
    if (!opened.ok || !opened.sessionId) throw failed("opening the thread's session", opened);
    return opened.sessionId;
  };
  const deliver = (session: string) => post(`/eve/factory/v1/session/${session}`, { message: text, clientContext: { board: { thread } }, idempotencyKey: key });
  let session = await open();
  let sent = await deliver(session);
  // The session ended since it was found (idle for too long, or reset): the thread gets a new one.
  if (sent.code === "session_not_active") {
    session = await open();
    sent = await deliver(session);
  }
  // A session that just started isn't taking messages for a moment, and eve says to try again. That's
  // every thread's first wake-up, so it's waited out here: failing it would cost the thread seconds.
  for (const wait of readyMs) {
    if (sent.code !== "session_not_ready") break;
    await delay(wait, undefined, { signal });
    sent = await deliver(session);
  }
  if (!sent.ok) throw failed("a wake-up", sent);
}
