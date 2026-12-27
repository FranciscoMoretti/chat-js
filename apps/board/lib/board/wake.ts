import { createHash } from "node:crypto";
import type { AgentMessage, Deliver } from "../dispatch-wake.ts";
import { setTimeout as delay } from "node:timers/promises";
import type { MessageView, WatcherContext } from "@vercel/board";
import { createModuleLogger } from "../logger.ts";
import { workerDispatch } from "../eve/worker-dispatch.ts";
import { byAgent, NAME, ORIGIN, wakeToken } from "./identity.ts";
import { mentionedActors } from "@vercel/board/schemas";
import { isNamedAgent } from "../workspace/agent-profile.ts";
import {
  activeAgentProfile,
  nativeAuthorActive,
} from "../workspace/agent-profiles.ts";
import { nativeAgentsEnabled } from "../workspace/native-agents.ts";
import { canContinueAssignedTask } from "../workspace/native-agent-routing.ts";
import { mentionsAgent } from "./mentions.ts";
import { boardPrincipalId, usesBoardServiceAuth } from "../local-board.ts";

// All the board sees of the agent: its watcher hands over every message posted where it tails, and
// reactions to the agent's own messages. The agent reads the thread and decides what each needs.

/** The service principal behind all profiles on this Board. */
let principalPromise: Promise<string> | undefined;
const own = async (board: Pick<WatcherContext["board"], "me">) =>
  await (principalPromise ??= board.me().then((me) => me.principal)).catch(
    (error: unknown) => {
      principalPromise = undefined;
      throw error;
    }
  );

export const wakePrompt = (
  message: MessageView,
  directMention: boolean
): string => {
  const thread = message.re ?? message.id;
  const summary =
    message.re !== undefined && message.re !== null
      ? `New message #${message.id} in board thread #${thread}.`
      : `New board thread #${thread}.`;
  return `${summary} Read the thread with vb. ${directMention ? "The channel will publish your final answer." : "Use vb reply if the team needs an answer."}\n\n${JSON.stringify(
    {
      text: message.text.slice(0, 4000),
    }
  )}`;
};

const named = (actor: string) =>
  actor.startsWith(`${boardPrincipalId}+`) &&
  isNamedAgent(actor.split("+").at(-1) ?? "");
const namedAgentThread = async (
  board: WatcherContext["board"],
  message: MessageView,
  thread: string
) => {
  if (named(message.by.actor)) {
    return true;
  }
  if (message.by.principal !== boardPrincipalId) {
    return false;
  }
  if (mentionedActors(message.text).some(named)) {
    return await nativeAuthorActive(message.by.profile);
  }
  const { message: root } = await board.thread(thread, { limit: 1 });
  const assignee = root.task?.for;
  if (
    assignee === null ||
    assignee === undefined ||
    !named(assignee) ||
    !(await nativeAuthorActive(message.by.profile))
  ) {
    return false;
  }
  // Pending named work remains with Board even if its agent is paused. Once
  // work has started or settled, the legacy watcher may handle an unavailable
  // assignee's conversation.
  return (
    message.re === null ||
    !canContinueAssignedTask(root.task) ||
    (await activeAgentProfile(assignee.split("+").at(-1) ?? "")) !== null
  );
};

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
    const principal = await own(board);
    const self =
      byAgent(message.by, principal) || byAgent(message.by, boardPrincipalId);
    if (self && message.schedule === undefined) {
      return;
    }
    directMention =
      !self &&
      !message.schedule &&
      mentionsAgent(
        message.text,
        usesBoardServiceAuth() ? boardPrincipalId : principal,
        NAME
      );
    if (
      !directMention &&
      nativeAgentsEnabled() &&
      (await namedAgentThread(board, message, thread))
    ) {
      return;
    }
    text = wakePrompt(message, directMention);
  } else if (event.type === "reaction.added") {
    const me = await own(board);
    const authoredByAgent =
      byAgent(message.by, boardPrincipalId) || byAgent(message.by, me);
    const selfReaction =
      byAgent(event.payload.by, boardPrincipalId) ||
      byAgent(event.payload.by, me);
    if (!authoredByAgent || selfReaction) {
      return;
    }
    text = `${event.actor?.name ?? "Someone"} reacted :${event.payload.emoji}: to your message #${message.id} in board thread #${thread}.`;
  } else {
    return;
  }
  await sendToAgent(
    board,
    { thread, key: event.cursor, post: message.id, text, directMention },
    deliver
  );
};

/**
 * Delivers a message to the agent, trying 3 times, and says so in the thread if it never gets there.
 * Throwing instead would lose it quietly: the board retries a watcher a few times, then drops the event.
 */
const logger = createModuleLogger("board.wake");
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
      deadline.reject(new Error("Board delivery timed out"));
    },
    { once: true }
  );
  let attempts = 0;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      if (attempt > 1) {
        // eslint-disable-next-line no-await-in-loop -- Back off before retrying the same delivery.
        await delay(retryMs * (attempt - 1), undefined, { signal });
      }
      signal.throwIfAborted();
      attempts += 1;
      // eslint-disable-next-line no-await-in-loop -- Never deliver the same wake concurrently.
      await Promise.race([deliver(message, signal), deadline.promise]);
      return;
    } catch {
      if (signal.aborted) {
        break;
      }
    }
  }
  // Upstream errors can contain request bodies, headers or connection strings.
  logger.error(
    { attempts, reason: signal.aborted ? "deadline" : "delivery" },
    "Board could not start the agent"
  );
  await board.reply(
    message.thread,
    "The agent couldn't start. Reply here to try again."
  );
};

/** How long to wait, each time, for a session that just started to take its first message: about a second in all, usually. */
const READY_MS = [250, 500, 1000, 2000];

export const wakeConnection = async () => {
  const token = await wakeToken();
  if (token === null || token === "") {
    throw new Error("Missing Board worker authorization.");
  }
  const headers: Record<string, string> = usesBoardServiceAuth()
    ? {}
    : { "x-vercel-trusted-oidc-idp-token": token };
  return {
    baseUrl: process.env.WORKER_ORIGIN ?? ORIGIN,
    auth: { bearer: token },
    redirect: "error" as const,
    headers,
  };
};

export const deliverWake = async (
  { thread, key, text, directMention, destination }: AgentMessage,
  signal: AbortSignal
) => {
  const { baseUrl, headers, auth, redirect } = await wakeConnection();
  const worker = workerDispatch(
    async (path, init) =>
      await fetch(new URL(path, baseUrl), {
        ...init,
        redirect,
        headers: {
          ...headers,
          "content-type": "application/json",
          authorization: `Bearer ${auth.bearer}`,
        },
      })
  );
  return await worker.deliver(
    destination
      ? `workspace-${createHash("sha256")
          .update(
            JSON.stringify([
              destination.workspace,
              destination.userId,
              destination.membershipId,
              thread,
            ])
          )
          .digest("hex")}`
      : `thread-${thread}`,
    {
      message: text,
      clientContext: {
        board: { thread, destination, directMention: directMention === true },
      },
      idempotencyKey: key,
    },
    signal,
    READY_MS
  );
};
