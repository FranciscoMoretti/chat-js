import type { BoardAgentRuntime } from "@/integrations/board/native-agent-runtime";

export default {
  wakePath: "/eve/v1/chatjs-native-board",
  resolve(event) {
    if (event.kind !== "message") {
      return [event.recipient];
    }
    if (!event.reply) {
      // The ready task already wakes its assignee.
      return event.mentions.filter((actor) => actor !== event.assignee);
    }
    if (event.mentions.length || event.mentionsDefault) {
      return event.mentions;
    }
    return event.canContinue && event.assignee !== null ? [event.assignee] : [];
  },
  configure(agent) {
    return {
      model: agent.model,
      instructions: `You are ${agent.name}. ${agent.instructions}\nRespond in the current thread. If you hold a task, finish with complete_task, block_task, or fail_task using the outcome. Never invent evidence of external actions.`,
    };
  },
} satisfies BoardAgentRuntime;
