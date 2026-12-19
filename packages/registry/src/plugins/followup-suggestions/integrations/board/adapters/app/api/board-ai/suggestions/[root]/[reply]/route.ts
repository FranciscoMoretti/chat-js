import { boardGeneration } from "@/chatjs/integrations/board/generation-queries";
import { boardSuggestions } from "@/chatjs/plugins/followup-suggestions/board-schema";
import { generateSuggestions } from "@/chatjs/plugins/followup-suggestions/suggestion-model";
import { agentConfig } from "@/lib/agent-config";

export const POST = async (
  request: Request,
  { params }: { params: Promise<{ root: string; reply: string }> }
) => {
  const { root, reply } = await params;
  const config = agentConfig.tools.followupSuggestions;
  const context = await boardGeneration(request, root);
  if (context instanceof Response) {
    return context;
  }
  const { thread, agentActor } = context;
  const message = thread.replies.find((item) => item.id === reply);
  if (
    !config.enabled ||
    !message ||
    message.deleted ||
    message.by.actor !== agentActor ||
    !message.text.trim()
  ) {
    return new Response(null, { status: 404 });
  }
  const user = thread.message.text;
  const assistant = message.text;
  return await context.generate(
    boardSuggestions,
    config.default,
    [reply, String(message.revision), user, assistant],
    async (model) => await generateSuggestions(model, { user, assistant }),
    message
  );
};
