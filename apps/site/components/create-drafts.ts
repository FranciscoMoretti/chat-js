import type { InstallationSelection } from "../../../packages/registry/installation";
import type { BoardAppSelection } from "../../../packages/registry/board-app-selection";
import {
  authSelectionSchema,
  defaultAuthProviders,
} from "../../../packages/registry/installation";
import {
  defaultFactoryBoardBackend,
  defaultFactoryGateway,
  factoryBoardBackends,
  factoryInstallation,
} from "./create-interfaces";
import {
  defaultFactoryAgent,
  readFactoryAgent,
  validFactoryModel,
} from "./create-factory-agent";
import {
  readInstallationSelection,
  startingInstallation,
} from "./create-model";
import type { CreateProvider } from "./create-model";

export type BoardDraft = InstallationSelection & { app: BoardAppSelection };

const readLegacyBoardDraft = (
  query: URLSearchParams,
  gateways: readonly CreateProvider[],
  initialStorage: InstallationSelection["storage"]
) => {
  const legacyBoard = query.get("ui") === "board";
  const storageFromLink = legacyBoard ? initialStorage : undefined;
  const legacyAgent = readFactoryAgent(query.get("factoryAgent"));
  const agent =
    legacyAgent.model !== undefined && !validFactoryModel(legacyAgent.model)
      ? { ...legacyAgent, model: undefined }
      : legacyAgent;
  const backend = factoryBoardBackends.find(
    (id) => id === query.get("boardBackend")
  );
  const gateway = gateways.find(({ id }) => id === query.get("boardGateway"));
  return factoryInstallation({
    gateway: gateway?.id ?? defaultFactoryGateway,
    auth:
      authSelectionSchema.safeParse(query.get("boardAuth")?.split(",")).data ??
      defaultAuthProviders,
    storage: storageFromLink ?? startingInstallation.storage,
    backend: backend ?? defaultFactoryBoardBackend,
    agent,
    search: query.get("boardSearch") !== "false",
  });
};

export const readCreateDrafts = (
  query: URLSearchParams,
  gateways: readonly CreateProvider[],
  storage: readonly CreateProvider[]
) => {
  const shared = readInstallationSelection(query, gateways, storage);
  const boardPreset = query.get("board");
  const savedBoard =
    boardPreset === null
      ? shared
      : readInstallationSelection(
          new URLSearchParams({ app: boardPreset }),
          gateways,
          storage
        );
  const board: BoardDraft =
    savedBoard?.app?.kind === "board"
      ? {
          ...savedBoard,
          app: savedBoard.app,
          storage:
            savedBoard.storage ??
            (savedBoard.app.backend === "managed"
              ? startingInstallation.storage
              : { source: "memory", options: {} }),
        }
      : readLegacyBoardDraft(
          query,
          gateways,
          boardPreset === null ? shared?.storage : undefined
        );
  return {
    board,
    chat: shared?.app?.kind === "board" ? startingInstallation : shared,
    inferredApp: shared?.app?.kind ?? "chat",
  };
};

export const resolveBoardDraft = (draft: BoardDraft): BoardDraft => ({
  ...draft,
  app: { ...draft.app, agent: draft.app.agent ?? defaultFactoryAgent },
  storage: draft.app.backend === "managed" ? undefined : draft.storage,
});
