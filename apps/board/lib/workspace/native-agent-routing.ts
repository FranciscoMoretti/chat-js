import type { BoardTargetResolver } from "@eve/board/channel";
import { installedBoardAgentRuntime } from "../../chatjs/generated/installed-board-agent-runtime.ts";
import { nativeAgentsEnabled } from "./native-agents.ts";
import { listAgentDirectory, nativeAuthorActive } from "./agent-profiles.ts";
import { legacyId } from "./policy.ts";
import type { BoardAgentRuntime } from "../../integrations/board/native-agent-runtime";
import { agentProfileHandle, isNamedAgent } from "./agent-profile.ts";

import { directAgentProfile, parseDirectChannel } from "./direct.ts";
import { mentionsAgent } from "../board/mentions.ts";
import { channel, projectName } from "../project.ts";

interface Candidate {
  id: string;
  paused: boolean;
}

interface TaskContext {
  for: string | null;
  state: string;
  claim?: { actor: string; until: string } | null;
}

/** Ordinary replies can continue an active claim or discuss settled work. A
 * waiting, unclaimed or expired task must first pass Board's ready-task path. */
export const canContinueAssignedTask = (task: TaskContext | undefined) => {
  if (!task || task.for === null) {
    return false;
  }
  if (["completed", "failed", "canceled"].includes(task.state)) {
    return true;
  }
  return (
    task.state === "claimed" &&
    task.claim?.actor === task.for &&
    Date.parse(task.claim.until) > Date.now()
  );
};

interface Message {
  id: string;
  text: string;
  re: string | null;
  channel: string;
  by: { actor: string; principal: string; profile: string | null };
  task?: TaskContext;
}

type Match =
  | {
      kind: "message";
      message: Message;
      mentions: readonly string[];
      self: { actor: string };
      thread: () => Promise<Message>;
    }
  | { kind: "task"; task: Message; self: { actor: string } };

const directTargets = (
  match: Match,
  agents: readonly Candidate[],
  principal: string,
  direct: { human: string; agent: string },
  resolve: BoardAgentRuntime["resolve"]
) => {
  if (match.kind !== "message") {
    return [];
  }
  const { message } = match;
  const recipient = `${principal}+${direct.agent}`;
  const agent = agents.find(
    (item) => !item.paused && agentProfileHandle(item.id) === direct.agent
  );
  if (
    message.by.principal !== principal ||
    message.by.profile !== direct.human ||
    agent === undefined ||
    !resolve({
      kind: "direct",
      recipient,
    }).includes(recipient)
  ) {
    return [];
  }
  const profile = directAgentProfile(direct.human, direct.agent);
  return [
    {
      profile,
      can: { [message.channel]: ["read", "post", "react"] as const },
      sessionAddress: `${legacyId}:${agent.id}:direct:${direct.human}:${message.re ?? message.id}`,
      authAttributes: { chatjsAgentId: agent.id, chatjsBoardProfile: profile },
    },
  ];
};

// Explicit mentions and task assignments choose named agents. Human followups
// without an explicit recipient continue the assignee's thread session.
export const nativeTargets = async (
  match: Match,
  agents: readonly Candidate[],
  prefix: string,
  resolve: BoardAgentRuntime["resolve"]
) => {
  const principal = match.self.actor;
  const message = match.kind === "task" ? match.task : match.message;
  const direct = parseDirectChannel(message.channel);
  if (direct) {
    return directTargets(match, agents, principal, direct, resolve);
  }
  if (!message.channel.startsWith(prefix)) {
    return [];
  }
  const candidates = agents.filter((agent) => !agent.paused);
  const actor = (agent: Candidate) =>
    `${principal}+${agentProfileHandle(agent.id)}`;
  let selected: readonly string[];
  if (match.kind === "task") {
    const recipient = match.task.task?.for;
    if (recipient === undefined || recipient === null) {
      return [];
    }
    selected = resolve({ kind: "task", recipient }).filter(
      (id) => id === recipient
    );
  } else {
    if (
      message.by.principal !== principal ||
      message.by.profile === null ||
      isNamedAgent(message.by.profile) ||
      message.by.profile === "agent"
    ) {
      return [];
    }
    const { task } = await match.thread();
    selected = resolve({
      kind: "message",
      reply: message.re !== null,
      mentions: match.mentions,
      mentionsDefault: mentionsAgent(message.text, principal, projectName()),
      assignee: task?.for ?? null,
      canContinue: canContinueAssignedTask(task),
    });
  }
  const recipients = candidates.filter((agent) =>
    selected.includes(actor(agent))
  );
  const thread = message.re ?? message.id;
  return recipients.map((agent) => {
    const profile = agentProfileHandle(agent.id);
    return {
      profile,
      can: { [prefix]: ["read", "post", "react", "label"] as const },
      sessionAddress: `${legacyId}:${agent.id}:${thread}`,
      authAttributes: { chatjsAgentId: agent.id, chatjsBoardProfile: profile },
    };
  });
};

export const resolveBoardMatch: BoardTargetResolver = async (match) => {
  const runtime = installedBoardAgentRuntime;
  if (!nativeAgentsEnabled() || !runtime) {
    return [];
  }
  const message = match.kind === "task" ? match.task : match.message;
  if (
    message.deleted ||
    message.by.principal !== match.self.actor ||
    message.by.actor !== `${match.self.actor}+${message.by.profile}` ||
    !(await nativeAuthorActive(message.by.profile))
  ) {
    return [];
  }
  if (match.kind === "message" && message.re !== null) {
    const root = await match.thread();
    if (
      root.deleted ||
      root.id !== message.re ||
      root.channel !== message.channel
    ) {
      return [];
    }
  }
  const directory = await listAgentDirectory(legacyId);
  return await nativeTargets(
    match,
    directory.filter(
      (agent) =>
        !agent.deleted &&
        (parseDirectChannel(message.channel) !== null ||
          agent.sharedWith.includes(legacyId))
    ),
    `${channel()}/`,
    runtime.resolve
  );
};
