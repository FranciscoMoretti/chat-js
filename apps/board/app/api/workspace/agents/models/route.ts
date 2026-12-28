import { agentConfig } from "@/lib/agent-config";
import { languageModelChoices } from "@/lib/ai/model-choices";
import { loadModelCatalog } from "@/lib/ai/model-catalog";
import { mayManageAgents } from "@/lib/workspace/agent-profiles";
import { authorizeBoard } from "@/lib/workspace/access";

export const GET = async (request: Request) => {
  const member = await authorizeBoard(request);
  if (member instanceof Response) {
    return member;
  }
  if (!mayManageAgents(member)) {
    return new Response(null, { status: 403 });
  }
  try {
    const models = await loadModelCatalog();
    const choices = languageModelChoices(models, agentConfig)
      .filter((model) => model.toolCall !== false)
      .map(({ id, name, owned_by, reasoning }) => ({
        id,
        name,
        provider: owned_by,
        reasoning,
      }));
    return Response.json(choices, {
      headers: { "cache-control": "private, no-store" },
    });
  } catch {
    return new Response(null, { status: 503 });
  }
};
