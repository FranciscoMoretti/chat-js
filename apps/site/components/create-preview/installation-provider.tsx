"use client";

import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import {
  parseAsBoolean,
  parseAsArrayOf,
  parseAsString,
  parseAsStringLiteral,
  useQueryStates,
} from "nuqs";
import {
  defaultFactoryModel,
  encodeFactoryAgent,
  readFactoryAgent,
} from "../create-factory-agent";
import type { FactoryAgentDraft } from "../create-factory-agent";
import {
  appInterfaces,
  defaultFactoryBoardBackend,
  defaultFactoryGateway,
  defaultFactoryPlugins,
  factoryBoardBackends,
} from "../create-interfaces";
import type {
  AppInterface,
  FactoryBoardBackend,
  FactoryOptions,
} from "../create-interfaces";
import {
  readInstallationSelection,
  encodeInstallationQuery,
} from "../create-model";
import type { CreateProvider } from "../create-model";
import { resolveInstallationSelection } from "../../../../packages/registry/installation-catalog";
import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import type { InstallationSelection } from "../../../../packages/registry/installation";
import {
  authProviders,
  authSelectionSchema,
  defaultAuthProviders,
} from "../../../../packages/registry/installation";

type InstallationContextValue = Readonly<{
  ui: AppInterface;
  factoryOptions: Readonly<FactoryOptions>;
  factoryAgent: Readonly<FactoryAgentDraft>;
  factoryModel: string;
  factoryGateway: Readonly<{
    id: string;
    title: string;
    requirements: readonly string[];
  }>;
  setFactoryGateway: (id: string) => void;
  boardBackend: FactoryBoardBackend;
  boardAuth: NonNullable<InstallationSelection["auth"]>;
  setBoardAuth: (auth: NonNullable<InstallationSelection["auth"]>) => void;
  setBoardBackend: (backend: FactoryBoardBackend) => void;
  updateFactoryAgent: (options: Readonly<Partial<FactoryAgentDraft>>) => void;
  setUi: (ui: AppInterface) => void;
  updateFactory: (options: Readonly<Partial<FactoryOptions>>) => void;
  catalog: readonly InstallationCatalogItem[];
  resolution: ReturnType<typeof resolveInstallationSelection> | null;
  gateways: readonly CreateProvider[];
  storageProviders: readonly CreateProvider[];
  installation: InstallationSelection | null;
  scenario: "ready" | "mutation-error";
  update: (selection: InstallationSelection) => void;
}>;
const InstallationContext = createContext<InstallationContextValue | null>(
  null
);

export const InstallationProvider = ({
  catalog,
  children,
}: Readonly<{
  catalog: readonly InstallationCatalogItem[];
  children: ReactNode;
}>) => {
  const { gateways, storageProviders } = useMemo(
    () => ({
      gateways: catalog.flatMap((item) =>
        item.definition?.kind === "gateway"
          ? [{ id: item.definition.id, title: item.title }]
          : []
      ),
      storageProviders: catalog.flatMap((item) =>
        item.definition?.kind === "storage"
          ? [
              {
                id: item.definition.id,
                title: item.title,
                fields: item.definition.configFields,
              },
            ]
          : []
      ),
    }),
    [catalog]
  );
  const [params, setParams] = useQueryStates({
    app: parseAsString,
    ui: parseAsStringLiteral(appInterfaces).withDefault("chat"),
    factoryAgent: parseAsString,
    boardAuth: parseAsArrayOf(parseAsStringLiteral(authProviders)).withDefault(
      defaultAuthProviders
    ),
    boardGateway: parseAsStringLiteral(
      gateways.map(({ id }) => id)
    ).withDefault(defaultFactoryGateway),
    boardBackend: parseAsStringLiteral(factoryBoardBackends).withDefault(
      defaultFactoryBoardBackend
    ),
    boardSearch: parseAsBoolean.withDefault(defaultFactoryPlugins.search),
    boardImages: parseAsBoolean.withDefault(
      defaultFactoryPlugins["image-viewer"]
    ),
    boardVideo: parseAsBoolean.withDefault(
      defaultFactoryPlugins["video-viewer"]
    ),
    boardSpreadsheets: parseAsBoolean.withDefault(
      defaultFactoryPlugins["spreadsheet-viewer"]
    ),
    // Test-only fault injection; never included in shared or installation URLs.
    __previewScenario: parseAsStringLiteral([
      "ready",
      "mutation-error",
    ]).withDefault("ready"),
  });
  const installation = useMemo(() => {
    const query = new URLSearchParams();
    if (params.app !== null) {
      query.set("app", params.app);
    }
    return readInstallationSelection(query, gateways, storageProviders);
  }, [params.app, gateways, storageProviders]);
  const resolution = useMemo(
    () =>
      installation === null
        ? null
        : resolveInstallationSelection(installation, catalog),
    [installation, catalog]
  );
  const factoryAgent = useMemo(
    () => readFactoryAgent(params.factoryAgent),
    [params.factoryAgent]
  );
  const factoryGateway = catalog.find(
    (item) =>
      item.definition?.kind === "gateway" &&
      item.definition.id === params.boardGateway
  );
  const factoryGatewayDefinition =
    factoryGateway?.definition?.kind === "gateway"
      ? factoryGateway.definition
      : undefined;
  const value = useMemo<InstallationContextValue>(
    () => ({
      ui: params.ui,
      factoryAgent,
      factoryModel:
        factoryAgent.model ??
        (params.boardGateway === defaultFactoryGateway
          ? defaultFactoryModel
          : (factoryGatewayDefinition?.defaults.workflows.chat ?? "")),
      factoryGateway: {
        id: params.boardGateway,
        title: factoryGateway?.title ?? params.boardGateway,
        requirements:
          factoryGatewayDefinition?.envRequirements.map((requirement) =>
            requirement.options.map((option) => option.join(" + ")).join(" or ")
          ) ?? [],
      },
      setFactoryGateway: (boardGateway) => {
        void setParams((current) => ({
          boardGateway,
          factoryAgent: encodeFactoryAgent({
            ...readFactoryAgent(current.factoryAgent),
            model: undefined,
          }),
        }));
      },
      boardBackend: params.boardBackend,
      boardAuth:
        authSelectionSchema.safeParse(params.boardAuth).data ??
        defaultAuthProviders,
      setBoardAuth: (boardAuth) => {
        void setParams({ boardAuth });
      },
      setBoardBackend: (boardBackend) => {
        void setParams({ boardBackend });
      },
      updateFactoryAgent: (options) => {
        void setParams((current) => ({
          factoryAgent: encodeFactoryAgent({
            ...readFactoryAgent(current.factoryAgent),
            ...options,
          }),
        }));
      },
      factoryOptions: {
        search: params.boardSearch,
        "image-viewer": params.boardImages,
        "video-viewer": params.boardVideo,
        "spreadsheet-viewer": params.boardSpreadsheets,
      },
      setUi: (ui) => {
        void setParams({ ui });
      },
      updateFactory: (options) => {
        void setParams({
          boardSearch: options.search,
          boardImages: options["image-viewer"],
          boardVideo: options["video-viewer"],
          boardSpreadsheets: options["spreadsheet-viewer"],
        });
      },
      catalog,
      resolution,
      gateways,
      storageProviders,
      installation,
      scenario: params.__previewScenario,
      update: (selection) => {
        void setParams(encodeInstallationQuery(selection));
      },
    }),
    [
      catalog,
      resolution,
      gateways,
      storageProviders,
      installation,
      params.__previewScenario,
      params.ui,
      params.boardBackend,
      params.boardAuth,
      params.boardGateway,
      factoryAgent,
      factoryGateway,
      factoryGatewayDefinition,
      params.boardSearch,
      params.boardImages,
      params.boardVideo,
      params.boardSpreadsheets,
      setParams,
    ]
  );
  return <InstallationContext value={value}>{children}</InstallationContext>;
};

export const useInstallation = (): InstallationContextValue => {
  const value = useContext(InstallationContext);
  if (!value) {
    throw new Error("Create requires InstallationProvider.");
  }
  return value;
};
