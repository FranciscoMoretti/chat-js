import { boardGeneration } from "@/chatjs/shared/board/generation-queries";
import { boardSuggestions } from "@/chatjs/plugins/followup-suggestions/database/tables";
import {
  generateSuggestions,
  suggestionModel,
} from "@/chatjs/plugins/followup-suggestions/suggestion-model";

export const POST = async (
  request: Request,
  { params }: { params: Promise<{ root: string; reply: string }> }
) => {
  const { root, reply } = await params;
  const context = await boardGeneration(request, root);
  if (context instanceof Response) {
    return context;
  }
  const { thread, agentActor } = context;
  const message = thread.replies.find((item) => item.id === reply);
  if (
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
    suggestionModel,
    [reply, String(message.revision), user, assistant],
    async (model) => await generateSuggestions(model, { user, assistant }),
    message
  );
};
