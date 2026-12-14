import {
  applications,
  pluginHost,
} from "../../../packages/registry/applications";
import type { ApplicationId } from "../../../packages/registry/applications";
import type { ProjectHosting } from "../../../packages/registry/infrastructure";
import type { InstallationSelection } from "../../../packages/registry/installation";
import { boardAgentView, splitBoardItems } from "./create-board-agent";
import type { FactoryBoardBackend } from "./create-interfaces";
import {
  boardInstallation,
  defaultFactoryBoardBackend,
  defaultFactoryGateway,
} from "./create-interfaces";
import { agentOnlySelection, startingInstallation } from "./create-model";
import { nativeHosting } from "./create-setup-presets";

// The draft keeps choices for inactive starters. Only the active selection
// crosses the boundary to the registry, preview and CLI.
export interface ProjectControls {
  boardBackend?: FactoryBoardBackend;
  boardItems?: string[] | null;
  boardSearch?: boolean | null;
  workerWorkflows?: ProjectHosting["workflows"] | null;
}

const isBoardSearch = (id: string) =>
  id === "board-search" || id === "@chatjs/board-search";

export const readProjectDraft = (
  imported: InstallationSelection | null,
  ui: ApplicationId,
  controls: ProjectControls
): {
  installation: InstallationSelection | null;
  retained?: ProjectControls;
} => {
  if (imported?.app?.kind === "board" && ui !== "board") {
    const { eve, boardItems } = splitBoardItems(
      imported.eve,
      controls.boardItems ?? []
    );
    return {
      installation: {
        ...imported,
        app: { kind: "chat" },
        eve,
        plugins: imported.plugins.filter((id) => !isBoardSearch(id)),
      },
      retained: {
        boardBackend: imported.app.backend,
        boardSearch:
          controls.boardSearch ?? imported.plugins.some(isBoardSearch),
        boardItems,
      },
    };
  }
  if (imported?.app?.kind === "none" && ui !== "none") {
    const { agent, eve, eveRegistries, registrySources, channels, hosting } =
      imported;
    return {
      installation: {
        ...startingInstallation,
        ...(hosting && {
          hosting: { target: hosting.target, database: hosting.database },
          ...(hosting.target === "self-hosted" && {
            storage: { source: "fs", options: {} },
          }),
        }),
        agent,
        eve,
        eveRegistries,
        registrySources,
        channels,
      },
      retained: {
        workerWorkflows: hosting?.workflows ?? controls.workerWorkflows,
      },
    };
  }
  return { installation: imported };
};

export const resolveCreateProject = (
  draft: InstallationSelection,
  ui: ApplicationId,
  controls: ProjectControls
) => {
  const { hosting, channels = [] } = draft;
  const selfHosted = hosting?.target === "self-hosted";
  const board = draft.app?.kind === "board" ? draft.app : undefined;
  const boardBackend = selfHosted
    ? "postgres"
    : (board?.backend ?? controls.boardBackend ?? defaultFactoryBoardBackend);
  const boardSearch =
    controls.boardSearch ?? (!board || draft.plugins.some(isBoardSearch));
  const boardAgent = boardAgentView(draft, controls.boardItems ?? []);
  const gatewayId = draft.gateway ?? defaultFactoryGateway;
  const storage = draft.storage ?? {
    source: selfHosted ? "fs" : "memory",
    options: {},
  };
  const webDefaults = (id: ApplicationId): InstallationSelection => {
    if (id === (draft.app?.kind ?? "chat")) {
      return draft;
    }
    const app = applications[id].selection.parse({ kind: id });
    return {
      ...draft,
      app,
      plugins: [...pluginHost(applications[id]).defaults],
      sandbox: applications[id].infrastructure.sandbox
        ? startingInstallation.sandbox
        : undefined,
      tools: [],
    };
  };
  const select = (): InstallationSelection => {
    if (ui === "none") {
      return agentOnlySelection(
        {
          ...draft,
          hosting: nativeHosting(draft, controls.workerWorkflows ?? null),
        },
        channels
      );
    }
    const web =
      ui === "board"
        ? boardInstallation({
            gateway: gatewayId,
            auth: draft.auth,
            storage: boardBackend === "postgres" ? storage : undefined,
            backend: boardBackend,
            hosting,
            agent: boardAgent,
            projectAgent: draft.agent,
            search: boardSearch,
          })
        : webDefaults(ui);
    return { ...web, channels: channels.length ? channels : undefined };
  };
  return {
    selection: select(),
    boardBackend,
    boardSearch,
    boardAgent,
    gatewayId,
    storage,
  };
};
