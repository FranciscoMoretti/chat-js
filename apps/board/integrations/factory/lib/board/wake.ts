import type { AgentMessage, Deliver } from "../dispatch-wake.ts";
import { setTimeout as delay } from "node:timers/promises";
import type { MessageView, WatcherContext } from "@vercel/board";
import { createModuleLogger } from "../../../../lib/logger.ts";
import { workerDispatch } from "../../../../lib/eve/worker-dispatch.ts";
import { byAgent, NAME, ORIGIN, wakeToken } from "./identity.ts";
import { mentionsFactory } from "./mentions.ts";
import { factoryPrincipal, usesBoardServiceAuth } from "../local-board.ts";

// All the board sees of the agent: its watcher hands over every message posted where it tails, and
// reactions to the agent's own messages. The agent reads the thread and decides what each needs.

/** The service principal behind all profiles on this Board. */
let principal: Promise<string> | undefined;
const own = (board: Pick<WatcherContext["board"], "me">) =>
  (principal ??= board.me().then((me) => me.principal)).catch((error: unknown) => {
    principal = undefined;
    throw error;
  });

export function wakePrompt(message: MessageView, directMention: boolean): string {
    const thread = message.re ?? message.id;
    const summary = message.re ? `New message #${message.id} in board thread #${thread}.` : `New board thread #${thread}.`;
    return `${summary} Read the thread with vb. ${directMention ? "The channel will publish your final answer." : "Use vb reply if the team needs an answer."}\n\n${JSON.stringify({
      text: message.text.slice(0, 4_000),
    })}`;
}

export async function wakeAgent({ event, board }: WatcherContext, deliver: Deliver): Promise<void> {
  const message = event.message;
  if (!message) return;
  const thread = message.re ?? message.id;
  let directMention = false;
  let text: string;
  if (event.type === "message.posted") {
    // Its own messages don't wake it, except the reminders it schedules for itself.
    const principal = await own(board);
    const self = byAgent(message.by, principal) || byAgent(message.by, factoryPrincipal);
    if (self && message.schedule === undefined) return;
    directMention = !self && !message.schedule && mentionsFactory(message.text, usesBoardServiceAuth() ? factoryPrincipal : principal, NAME);
    text = wakePrompt(message, directMention);
  } else if (event.type === "reaction.added") {
    const me = await own(board);
    const authoredByFactory = byAgent(message.by, factoryPrincipal) || byAgent(message.by, me);
    const selfReaction = byAgent(event.payload.by, factoryPrincipal) || byAgent(event.payload.by, me);
    if (!authoredByFactory || selfReaction) return;
    text = `${event.actor?.name ?? "Someone"} reacted :${event.payload.emoji}: to your message #${message.id} in board thread #${thread}.`;
  } else return;
  await sendToAgent(board, { thread, key: event.cursor, post: message.id, text, directMention }, deliver);
}

/**
 * Delivers a message to the agent, trying 3 times, and says so in the thread if it never gets there.
 * Throwing instead would lose it quietly: the board retries a watcher a few times, then drops the event.
 */
const logger = createModuleLogger("board.wake");
const DELIVERY_MS = 235_000;

export async function sendToAgent(board: Pick<WatcherContext["board"], "reply">, message: AgentMessage, deliver: Deliver, retryMs = 5_000) {
  // Keep time for a Board write before the route's 300-second limit.
  const signal = AbortSignal.timeout(DELIVERY_MS);
  const deadline = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  });
  let attempts = 0;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      if (attempt > 1) await delay(retryMs * (attempt - 1), undefined, { signal });
      signal.throwIfAborted();
      attempts += 1;
      await Promise.race([deliver(message, signal), deadline]);
      return;
    } catch {
      if (signal.aborted) break;
    }
  }
  // Upstream errors can contain request bodies, headers or connection strings.
  logger.error(
    { attempts, reason: signal.aborted ? "deadline" : "delivery" },
    "Board could not start the agent"
  );
  await board.reply(message.thread, "The agent couldn't start. Reply here to try again.");
}

/** How long to wait, each time, for a session that just started to take its first message: about a second in all, usually. */
const READY_MS = [250, 500, 1_000, 2_000];

export const wakeConnection = async () => {
  const token = await wakeToken();
  if (!token) throw new Error("Missing Board worker authorization.");
  const headers: Record<string, string> = usesBoardServiceAuth() ? {} : { "x-vercel-trusted-oidc-idp-token": token };
  return {
    baseUrl: process.env.FACTORY_WORKER_ORIGIN ?? ORIGIN,
    auth: { bearer: token },
    redirect: "error" as const,
    headers,
  };
};

export const deliverWake: Deliver = async ({ thread, key, text, directMention }, signal) => {
  const { baseUrl, headers, auth, redirect } = await wakeConnection();
  const worker = workerDispatch((path, init) => fetch(new URL(path, baseUrl), {
    ...init, redirect,
    headers: { ...headers, "content-type": "application/json", authorization: `Bearer ${auth.bearer}` },
  }));
  return await worker.deliver(`thread-${thread}`, { message: text, clientContext: { board: { thread, directMention: directMention === true } }, idempotencyKey: key }, signal, READY_MS);
};
