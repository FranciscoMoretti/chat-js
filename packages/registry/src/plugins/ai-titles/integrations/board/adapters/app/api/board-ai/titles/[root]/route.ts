import { boardGeneration } from "@/chatjs/integrations/board/generation-queries";
import { boardTitles } from "@/chatjs/plugins/ai-titles/board-schema";
import { generateTitle } from "@/chatjs/plugins/ai-titles/title-model";
import { agentConfig } from "@/lib/agent-config";

export const POST = async (
  request: Request,
  { params }: { params: Promise<{ root: string }> }
) => {
  const { root } = await params;
  const context = await boardGeneration(request, root);
  if (context instanceof Response) {
    return context;
  }
  const { text } = context.thread.message;
  if (!text.trim()) {
    return Response.json([]);
  }
  return await context.generate(
    boardTitles,
    agentConfig.workflows.title,
    [text],
    async (model) => {
      const generated = await generateTitle(model, JSON.stringify(text));
      const title = generated
        .slice(0, 40)
        .replace(/[,:;.?!]+$/u, "")
        .trim();
      return title.length === 0 ? [] : [title];
    }
  );
};
