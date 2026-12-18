import type { AgentMessage, Deliver } from "../dispatch-wake.ts";
import { setTimeout as delay } from "node:timers/promises";
import type { WatcherContext } from "@vercel/board";
import { workerDispatch } from "../../../../lib/eve/worker-dispatch.ts";
import { byAgent, NAME, ORIGIN, wakeToken } from "./identity.ts";
import { mentionsFactory } from "./mentions.ts";
import { factoryPrincipal, usesBoardServiceAuth } from "../local-board.ts";

// All the board sees of the agent: its watcher hands over every message posted where it tails, and
// reactions to the agent's own messages. The agent reads the thread and decides what each needs.

/** Who this deployment's own code writes as, read from the board once: the agent writes as it, under no profile. */
let principal: Promise<string> | undefined;
const own = async (board: Pick<WatcherContext["board"], "me">) =>
  await (principal ??= board.me().then((me) => me.principal)).catch(
    (error: unknown) => {
      principal = undefined;
      throw error;
    }
  );

export const wakeAgent = async (
  { event, board }: WatcherContext,
  deliver: Deliver
): Promise<void> => {
  const { message } = event;
  if (!message) {
    return;
  }
  const thread = message.re ?? message.id;
  let directMention = false;
  let text: string;
  if (event.type === "message.posted") {
    // Its own messages don't wake it, except the reminders it schedules for itself.
    const actor = await own(board);
    const self =
      byAgent(message.by, actor) || byAgent(message.by, factoryPrincipal);
    if (self && message.schedule === undefined) {
      return;
    }
    directMention =
      !self &&
      !message.schedule &&
      mentionsFactory(
        message.text,
        usesBoardServiceAuth() ? factoryPrincipal : actor,
        NAME
      );
    const summary =
      message.re !== null && message.re !== ""
        ? `New message #${message.id} in board thread #${thread}.`
        : `New board thread #${thread}.`;
    text = `${summary} Read the thread with vb. ${directMention ? "The channel will publish your final answer." : "Use vb reply if the team needs an answer."}\n\n${JSON.stringify(
      {
        text: message.text.slice(0, 4000),
      }
    )}`;
  } else if (event.type === "reaction.added") {
    const me = await own(board);
    const authoredByFactory =
      message.by.principal === factoryPrincipal || byAgent(message.by, me);
    const selfReaction =
      event.payload.by.principal === factoryPrincipal ||
      byAgent(event.payload.by, me);
    if (!authoredByFactory || selfReaction) {
      return;
    }
    text = `${event.actor?.name ?? "Someone"} reacted :${event.payload.emoji}: to your message #${message.id} in board thread #${thread}.`;
  } else {
    return;
  }
  await sendToAgent(
    board,
    { thread, key: event.cursor, text, directMention },
    deliver
  );
};

/**
 * Delivers a message to the agent, trying 3 times, and says so in the thread if it never gets there.
 * Throwing instead would lose it quietly: the board retries a watcher a few times, then drops the event.
 */
const DELIVERY_MS = 235_000;

export const sendToAgent = async (
  board: Pick<WatcherContext["board"], "reply">,
  message: AgentMessage,
  deliver: Deliver,
  retryMs = 5000
) => {
  // Keep time for a Board write before the route's 300-second limit.
  const signal = AbortSignal.timeout(DELIVERY_MS);
  const deadline = Promise.withResolvers<never>();
  signal.addEventListener(
    "abort",
    () => {
      deadline.reject(
        new DOMException("Board delivery timed out", "TimeoutError")
      );
    },
    { once: true }
  );
  let failure: unknown;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      if (attempt > 1) {
        // oxlint-disable-next-line no-await-in-loop -- Back off only after a failed delivery.
        await delay(retryMs * (attempt - 1), undefined, { signal });
      }
      signal.throwIfAborted();
      // oxlint-disable-next-line no-await-in-loop -- Only retry after the previous delivery failed.
      await Promise.race([deliver(message, signal), deadline.promise]);
      return;
    } catch (error) {
      failure = error;
      if (signal.aborted) {
        break;
      }
    }
  }
  console.error(
    `[factory] the agent couldn't start on board thread #${message.thread}:`,
    failure
  );
  const reason = (failure instanceof Error ? failure.message : String(failure))
    .split("\n")[0]
    .slice(0, 200);
  await board.reply(
    message.thread,
    `The agent couldn't start: \`${reason}\`. Reply here to try again.`
  );
};

/** How long to wait, each time, for a session that just started to take its first message: about a second in all, usually. */
const READY_MS = [250, 500, 1000, 2000];

export const deliverWake: Deliver = async (
  { thread, key, text, directMention },
  signal
) => {
  const token = await wakeToken();
  const origin = process.env.FACTORY_WORKER_ORIGIN ?? ORIGIN;
  const worker = workerDispatch(
    async (path, init) =>
      await fetch(new URL(path, origin), {
        ...init,
        redirect: "error",
        headers: {
          "content-type": "application/json",
          ...(token !== null && token !== ""
            ? { authorization: `Bearer ${token}` }
            : {}),
          ...(!usesBoardServiceAuth() && token !== null && token !== ""
            ? { "x-vercel-trusted-oidc-idp-token": token }
            : {}),
        },
      })
  );
  await worker.deliver(
    `thread-${thread}`,
    {
      message: text,
      clientContext: {
        board: { thread, directMention: directMention === true },
      },
      idempotencyKey: key,
    },
    signal,
    READY_MS
  );
};
