import { agentAudiences } from "@/lib/workspace/agent-audiences";
import { agentConfig } from "@/lib/agent-config";
import {
  EveModelUnavailableError,
  loadEveModelDefinition,
} from "@/lib/eve/resolve-model";
import { authorizeBoard } from "@/lib/workspace/access";
import { readBoardJson } from "@/lib/workspace/body";
import { agentChange, existingAgent } from "@/lib/workspace/agent-profile";
import {
  listAgentProfiles,
  mayManageAgents,
  deleteAgentProfile,
  saveAgentProfile,
} from "@/lib/workspace/agent-profiles";

export const GET = async (request: Request) => {
  const member = await authorizeBoard(request);
  if (member instanceof Response) {
    return member;
  }
  if (!mayManageAgents(member)) {
    return new Response(null, { status: 403 });
  }
  return Response.json(
    await listAgentProfiles(member.workspace.id, member.user.id),
    {
      headers: { "cache-control": "private, no-store" },
    }
  );
};

export const POST = async (request: Request) => {
  const member = await authorizeBoard(request);
  if (member instanceof Response) {
    return member;
  }
  if (!mayManageAgents(member)) {
    return new Response(null, { status: 403 });
  }
  const body = await readBoardJson(request, 40_000);
  if (body instanceof Response) {
    return body;
  }
  const input = agentChange.safeParse(body);
  if (!input.success) {
    return Response.json(
      { error: "Check the agent name, model and instructions." },
      { status: 400 }
    );
  }
  const { existing, ...fields } = input.data;
  const profiles = existing
    ? await listAgentProfiles(member.workspace.id, member.user.id)
    : [];
  const current = profiles.find(
    (profile) =>
      profile.id === existing?.id && profile.revision === existing.revision
  );
  if (existing && !current) {
    return new Response(null, { status: 409 });
  }
  if (fields.model !== null && fields.model !== current?.model) {
    try {
      const model = await loadEveModelDefinition(
        fields.model,
        agentConfig.disabledModels
      );
      if (model.toolCall === false) {
        return Response.json(
          { error: "Choose a model that supports task tools." },
          { status: 400 }
        );
      }
    } catch (error) {
      if (error instanceof EveModelUnavailableError) {
        return Response.json(
          { error: "Choose an available text model." },
          { status: 400 }
        );
      }
      return Response.json(
        { error: "The model catalog is unavailable. Try again." },
        { status: 503 }
      );
    }
  }
  if (fields.sharedWith.length) {
    const audiences = await agentAudiences(member.user);
    const allowed = new Set(audiences.map(({ id }) => id));
    if (fields.sharedWith.some((id) => !allowed.has(id))) {
      return new Response(null, { status: 403 });
    }
  }
  const result = await saveAgentProfile(member, fields, existing);
  if (result instanceof Response) {
    return result;
  }
  return Response.json(result);
};

export const DELETE = async (request: Request) => {
  const member = await authorizeBoard(request);
  if (member instanceof Response) {
    return member;
  }
  const body = await readBoardJson(request, 1000);
  if (body instanceof Response) {
    return body;
  }
  const existing = existingAgent.safeParse(body);
  if (!existing.success) {
    return new Response(null, { status: 400 });
  }
  return await deleteAgentProfile(member, existing.data);
};
