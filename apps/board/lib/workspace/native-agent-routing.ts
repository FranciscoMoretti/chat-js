import { agentProfileHandle, isNamedAgent } from "./agent-profile.ts";
import type { SavedAgent } from "./agent-profile.ts";
import { directAgentProfile, parseDirectChannel } from "./direct.ts";

interface Message {
  id: string;
  re: string | null;
  channel: string;
  by: { actor: string; principal: string; profile: string | null };
  task?: { for: string | null };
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
  agents: readonly SavedAgent[],
  principal: string,
  direct: { human: string; agent: string }
) => {
  if (match.kind !== "message") {
    return [];
  }
  const { message } = match;
  const agent = agents.find(
    (item) => !item.paused && agentProfileHandle(item.id) === direct.agent
  );
  if (
    message.by.principal !== principal ||
    message.by.profile !== direct.human ||
    agent === undefined
  ) {
    return [];
  }
  const profile = directAgentProfile(direct.human, direct.agent);
  return [
    {
      profile,
      can: { [message.channel]: ["read", "post", "react"] as const },
      sessionAddress: `${agent.id}:direct:${direct.human}:${message.re ?? message.id}`,
      authAttributes: { chatjsAgentId: agent.id, chatjsBoardProfile: profile },
    },
  ];
};

// Only explicit mentions and task assignments wake a named agent. A task's
// initial post belongs to the task event, so it cannot also start a second turn.
export const nativeTargets = async (
  match: Match,
  agents: readonly SavedAgent[],
  principal: string,
  prefix: string
) => {
  const message = match.kind === "task" ? match.task : match.message;
  const direct = parseDirectChannel(message.channel);
  if (direct) {
    return directTargets(match, agents, principal, direct);
  }
  if (!message.channel.startsWith(prefix)) {
    return [];
  }
  const candidates = agents.filter((agent) => !agent.paused);
  const actor = (agent: SavedAgent) =>
    `${principal}+${agentProfileHandle(agent.id)}`;
  let recipients: readonly SavedAgent[];
  if (match.kind === "task") {
    recipients = candidates.filter(
      (agent) => actor(agent) === match.task.task?.for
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
    if (
      message.re === null &&
      task?.for !== null &&
      task?.for !== undefined &&
      isNamedAgent(task.for.split("+").at(-1) ?? "")
    ) {
      return [];
    }
    recipients = candidates.filter((agent) =>
      match.mentions.includes(actor(agent))
    );
  }
  const thread = message.re ?? message.id;
  return recipients.map((agent) => {
    const profile = agentProfileHandle(agent.id);
    return {
      profile,
      can: { [prefix]: ["read", "post", "react", "label"] as const },
      sessionAddress: `${agent.id}:${thread}`,
      authAttributes: { chatjsAgentId: agent.id, chatjsBoardProfile: profile },
    };
  });
};
