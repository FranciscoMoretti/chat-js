import {
  applications,
  approvalIssue,
} from "../../../packages/registry/applications";
import type { InstallationSelection } from "../../../packages/registry/installation";
import {
  defaultAgentConfiguration,
  eveDefaultToolIds,
} from "../../../packages/registry/agent-configuration";
import {
  capabilityPolicy,
  portableModules,
  agentCapability,
  resolveAgentCapabilities,
} from "../../../packages/registry/agent-capabilities";
import type { AgentConfiguration } from "../../../packages/registry/agent-configuration";
import modules from "../../../packages/agent/presets/capabilities.json";

export const boardCapabilities = [
  ...portableModules,
  ...applications.board.optional,
];
export const boardEveVersion = modules.runtime;
export const boardRequiredCapabilities = applications.board.required;
const isBoardItem = (id: string) =>
  applications.board.optional.some((item) => item.id === id);
const boardPolicy = capabilityPolicy("board");
export const boardItemsFor = (
  items: readonly string[],
  channels?: readonly string[]
) =>
  items.filter(
    (id) =>
      isBoardItem(id) &&
      boardPolicy.dependencyIssue(id, items, channels) === undefined
  );

// A Board option can also be a registry entry supported by every agent.
// Keep those entries in the project when separating Board's local controls.
const sharedPolicy = capabilityPolicy("chat");
export const splitBoardItems = (
  eve: readonly string[] = [],
  controls: readonly string[] = []
) => {
  const items = [...new Set([...eve, ...boardItemsFor(controls)])];
  const local = new Set(
    boardItemsFor(items).filter(
      (id) => sharedPolicy.classify(id).kind === "unavailable"
    )
  );
  return {
    eve: items.filter((id) => !local.has(id)),
    boardItems: [...local],
  };
};

export const isBundledBoardItem = (id: string) =>
  agentCapability("board", id).kind === "required";
export const supportsBoardItem = (id: string) => {
  const { kind } = agentCapability("board", id);
  return kind === "native" || kind === "local";
};

export type BoardAgentDraft = Pick<
  AgentConfiguration,
  "model" | "reasoning"
> & {
  capabilities: string[];
};

export const validBoardModel = (model: string): boolean =>
  /^[^\s\p{Cc}]{1,200}$/u.test(model.trim());

/** Board displays only capabilities that its worker can install. The project
 * retains everything else, including registry sources and Chat model choices. */
export const boardAgentView = (
  project: Readonly<InstallationSelection>,
  boardItems: readonly string[] = []
): BoardAgentDraft => ({
  model: project.agent?.model,
  reasoning: project.agent?.reasoning ?? defaultAgentConfiguration.reasoning,
  capabilities: [
    ...new Set([
      ...resolveAgentCapabilities("board", project).selected,
      ...boardItemsFor(boardItems, project.channels),
    ]),
  ],
});

export const withBoardAgent = (
  project: Readonly<InstallationSelection>,
  draft: Readonly<BoardAgentDraft>
): InstallationSelection => {
  const { agent, eve = [] } = project;
  const defaults = agent?.defaultTools ?? true;
  const selected = new Set(draft.capabilities);
  const disabled = eveDefaultToolIds.filter((id) =>
    defaults && boardPolicy.selectable.includes(id)
      ? !selected.has(id)
      : !selected.has(id) && agent?.disabledDefaultTools?.includes(id) === true
  );
  return {
    ...project,
    agent: {
      ...agent,
      model: draft.model,
      reasoning: draft.reasoning,
      approval: agent?.approval ?? "never",
      defaultTools: defaults,
      disabledDefaultTools: disabled.length ? disabled : undefined,
    },
    eve: [
      ...eve.filter(
        (id) => !supportsBoardItem(id) || (isBoardItem(id) && selected.has(id))
      ),
      ...draft.capabilities.filter(
        (id) =>
          !isBoardItem(id) &&
          (!defaults || !boardPolicy.selectable.includes(id))
      ),
    ],
  };
};

export const boardAgentIssue = (agent: InstallationSelection["agent"]) =>
  approvalIssue("board", agent);
