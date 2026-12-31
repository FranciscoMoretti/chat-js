import { agentChange, savedAgent } from "@/integrations/board/agents";
import type {
  BoardAgentRequest,
  SavedAgent,
} from "@/integrations/board/agents";
import {
  agentProfileHandle,
  existingAgent,
} from "../../../board/lib/workspace/agent-profile";
import type { BoardMember } from "../../../board/lib/workspace/member";
import { directChannel } from "../../../board/lib/workspace/direct";

const sampleModels = [
  {
    id: "openai/gpt-5-mini",
    name: "GPT-5 Mini",
    provider: "OpenAI",
    reasoning: false,
  },
  {
    id: "openai/gpt-5-nano",
    name: "GPT-5 Nano",
    provider: "OpenAI",
    reasoning: false,
  },
  {
    id: "anthropic/claude-sonnet-4.5",
    name: "Claude Sonnet 4.5",
    provider: "Anthropic",
    reasoning: false,
  },
];
const sampleId = (index: number) =>
  `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
const initial: readonly SavedAgent[] = [
  {
    id: sampleId(1),
    handle: "developer",
    name: "Developer",
    instructions: "Review technical tasks and propose implementation steps.",
    model: "openai/gpt-5-mini",
    paused: false,
    revision: 1,
    sharedWith: ["legacy"],
  },
  {
    id: sampleId(2),
    handle: "accountant",
    name: "Accountant",
    instructions: "Review budgets and identify discrepancies.",
    model: "openai/gpt-5-nano",
    paused: false,
    revision: 1,
    sharedWith: ["legacy"],
  },
  {
    id: sampleId(3),
    handle: "project-manager",
    name: "Project Manager",
    instructions: "Coordinate milestones, tasks and handoffs.",
    model: null,
    paused: false,
    revision: 1,
    sharedWith: ["legacy"],
  },
];

export const createBoardAgentFixture = (refresh: () => void) => {
  let managed = false;
  const profiles = new Map(initial.map((profile) => [profile.id, profile]));
  const deleted = new Set<string>();
  let next = profiles.size + 1;
  let enabled = false;
  let installed = false;
  const reserveHandle = (name: string) => {
    const base =
      name
        .toLowerCase()
        .replaceAll(/[^a-z0-9]+/gu, "-")
        .replaceAll(/^-|-$/gu, "") || "agent";
    const handles = new Set([
      "agent",
      "ada",
      "francisco",
      ...[...profiles.values()].map(({ handle }) => handle),
    ]);
    let handle = base;
    for (let suffix = 2; handles.has(handle); suffix += 1) {
      handle = `${base}-${suffix}`;
    }
    return handle;
  };
  const request: BoardAgentRequest = async (resource, init) => {
    if (resource === "/models") {
      return Response.json(sampleModels);
    }
    if (typeof init?.body !== "string") {
      return new Response(null, { status: 400 });
    }
    const body: unknown = await new Response(init.body).json();
    if (init.method === "DELETE") {
      const { id, revision } = existingAgent.parse(body);
      if (profiles.get(id)?.revision !== revision || deleted.has(id)) {
        return new Response(null, { status: 409 });
      }
      deleted.add(id);
      refresh();
      return new Response(null, { status: 204 });
    }
    const { existing, ...fields } = agentChange.parse(body);
    const current = existing ? profiles.get(existing.id) : undefined;
    if (
      existing &&
      (!current ||
        current.revision !== existing.revision ||
        deleted.has(existing.id))
    ) {
      return new Response(null, { status: 409 });
    }
    const id = current?.id ?? sampleId(next);
    if (!current) {
      next += 1;
    }
    const profile = savedAgent.parse({
      ...fields,
      id,
      handle: current?.handle ?? reserveHandle(fields.name),
      revision: (current?.revision ?? 0) + 1,
    });
    profiles.set(profile.id, profile);
    refresh();
    return Response.json(profile);
  };
  return {
    request,
    configure: (hosted: boolean, value: boolean) => {
      const changed = enabled !== value || (value && managed !== hosted);
      managed = hosted;
      enabled = value;
      installed ||= value;
      if (changed) {
        refresh();
      }
    },
    list: () => [...profiles.values()].filter(({ id }) => !deleted.has(id)),
    members: (): BoardMember[] =>
      installed
        ? [...profiles.values()].map((profile) => ({
            actor: `board:client:${agentProfileHandle(profile.id)}`,
            kind: "agent",
            name: profile.name,
            handle: profile.handle,
            direct:
              managed || !enabled || profile.paused || deleted.has(profile.id)
                ? undefined
                : directChannel(
                    "m-preview-0000000000000000",
                    agentProfileHandle(profile.id)
                  ),
            available:
              enabled &&
              profile.sharedWith.includes("legacy") &&
              !profile.paused &&
              !deleted.has(profile.id),
          }))
        : [],
  };
};
