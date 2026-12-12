"use client";

import { CategoryNavigation, categoryLayout } from "./category-navigation";
import {
  capabilityPolicy,
  portableModules,
  resolveAgentCapabilities,
} from "../../../../packages/registry/agent-capabilities";
import { projectChannelIds } from "../../../../packages/registry/project-channels";
import { createCatalog } from "../../../../packages/registry/create-catalog";
import { AgentCategoryIcon } from "./agent-category-icon";
import { CapabilityRow } from "./capability-row";
import {
  defaultAgentConfiguration,
  eveDefaultToolIds,
} from "../../../../packages/registry/agent-configuration";
import { FeatureChoices } from "./installation-choices";
import { ConfigurationSection } from "./configuration-section";
import {
  agentPresetIds,
  agentPresets,
} from "../../../../packages/registry/agent-presets";
import { Database } from "lucide-react";
import { catalogItemAddress } from "../../../../packages/registry/installation-catalog";
import { RegistrySourcesPanel } from "./registry-sources-panel";
import { RegistryCapabilityForm } from "./registry-capability-form";
import { portableChatjsCapabilities } from "../../../../packages/registry/chatjs-capabilities";
import { useState } from "react";
import type { ReactNode } from "react";
import useSWR from "swr";
import {
  eveCategories,
  eveCompositionIssue,
  eveCatalogItemsSchema,
  selectedCapability,
} from "../../../../packages/registry/eve-catalog";
import type { EveCatalogItem } from "../../../../packages/registry/eve-catalog";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { Input } from "@/vendor/shadcn-create/styles/base-nova/ui/input";
import { useInstallation } from "./installation-provider";
import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import {
  boardCapabilities,
  boardRequiredCapabilities,
} from "../create-board-agent";
import {
  registryDiscoveryUrl,
  unavailableRegistryItems,
} from "./registry-sources";

const reservedAgentAnchors = new Set(["registries", "sandbox", "unavailable"]);
const categoryAnchor = (category: string) =>
  reservedAgentAnchors.has(category) ? `category:${category}` : category;

export const fetchCatalog = async (url: string): Promise<EveCatalogItem[]> => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      "EVE’s catalog could not be loaded. Your selections are preserved."
    );
  }
  return eveCatalogItemsSchema.parse(await response.json());
};

export const boardCatalogItems = (
  data: readonly EveCatalogItem[],
  selected: readonly string[]
) => {
  const boardItems = new Map(
    data
      .filter((item) => item.requiresChatJS !== true)
      .map((item) => [item.id, item])
  );
  const bundled = new Set<string>(
    boardRequiredCapabilities.map(({ id }) => id)
  );
  for (const capability of [
    ...boardCapabilities,
    ...boardRequiredCapabilities,
  ]) {
    const current = boardItems.get(capability.id);
    const fallback = selectedCapability(capability.id);
    const included = bundled.has(capability.id);
    boardItems.set(capability.id, {
      ...fallback,
      ...current,
      id: capability.id,
      category: capability.id.split("/")[0],
      title: current?.title ?? capability.title,
      description: current?.description ?? capability.description,
      source: included ? "Board" : (current?.source ?? fallback.source),
      docs:
        current?.docs ?? (included ? "https://eve.dev/docs" : fallback.docs),
    });
  }
  for (const id of selected) {
    if (!boardItems.has(id)) {
      boardItems.set(id, selectedCapability(id));
    }
  }
  return [...boardItems.values()];
};

export const useCatalogChoices = () => {
  const {
    ui,
    channels,
    setChannels,
    externalEveItems,
    externalRegistryUrls,
    listedExternalAddresses,
    registryResults,
    installation,
    resolution,
    update,
    catalog,
    boardAgent,
    updateBoardAgent,
  } = useInstallation();
  const board = ui === "board";
  const selected = board
    ? boardAgent.capabilities
    : (installation?.[createCatalog.eveItem.target] ?? []);
  const capabilities = resolveAgentCapabilities(ui, installation ?? {});
  const enabled = [
    ...new Set([
      ...selected,
      ...channels.map((id) => `channel/${id}`),
      ...capabilities.selected,
      ...capabilities.required,
    ]),
  ];
  const selectedAppTools =
    resolution?.selection.tools ?? installation?.tools ?? [];
  const selectedAppPlugins =
    resolution?.selection.plugins ?? installation?.plugins ?? [];
  const selectedAppAddresses = new Set([
    ...selectedAppTools,
    ...selectedAppPlugins,
  ]);
  const appTools =
    board || ui === "none"
      ? []
      : catalog.filter((item) =>
          item.address === undefined
            ? item.definition?.kind === "tool" &&
              item.definition.agentCategory !== undefined &&
              !selected.includes(`@chatjs/${item.name}`)
            : (listedExternalAddresses.has(item.address) ||
                selectedAppAddresses.has(item.address)) &&
              (item.definition?.kind === "tool" ||
                item.definition?.kind === "plugin")
        );
  const isAppItemSelected = (item: (typeof appTools)[number]) =>
    (item.definition?.kind === "plugin"
      ? selectedAppPlugins
      : selectedAppTools
    ).includes(catalogItemAddress(item));
  const pendingRegistries = new Set(
    installation?.registrySources
      ?.filter(
        (source) =>
          registryResults?.[registryDiscoveryUrl(source)] === undefined
      )
      .map((source) => source.url)
  );
  const unavailable =
    installation === null || board
      ? []
      : unavailableRegistryItems(
          installation,
          catalog,
          externalRegistryUrls
        ).filter((item) => !pendingRegistries.has(item.registryUrl));
  const selectedCount =
    enabled.length +
    appTools.filter((item) => isAppItemSelected(item)).length +
    unavailable.length;
  const toggle = (id: string, checked: boolean) => {
    const channel = projectChannelIds.find((name) => `channel/${name}` === id);
    if (channel) {
      setChannels(
        checked
          ? [...new Set([...channels, channel])]
          : channels.filter((name) => name !== channel)
      );
      return;
    }
    const selection = checked
      ? [...selected, id]
      : selected.filter((item) => item !== id);
    if (board) {
      updateBoardAgent({ capabilities: selection });
      return;
    }
    if (!installation) {
      return;
    }
    const defaultTool = eveDefaultToolIds.find((tool) => tool === id);
    const agent = installation.agent ?? defaultAgentConfiguration;
    if (defaultTool !== undefined) {
      const disabled = (agent.disabledDefaultTools ?? []).filter(
        (tool) => tool !== defaultTool
      );
      if (!checked && agent.defaultTools) {
        disabled.push(defaultTool);
      }
      update({
        ...installation,
        agent: {
          ...agent,
          disabledDefaultTools: disabled.length ? disabled : undefined,
        },
        eve:
          checked && !agent.defaultTools
            ? [...selected, id]
            : selected.filter((item) => item !== id),
      });
      return;
    }
    update({
      ...installation,
      eve: selection,
    });
  };
  return {
    appTools,
    board,
    catalog,
    enabled,
    selected,
    selectedAppTools,
    selectedAppPlugins,
    externalEveItems,
    externalRegistryUrls,
    unavailable,
    installation,
    update,
    selectedCount,
    toggle,
  };
};

const agentGroups = ({
  appTools,
  board,
  catalog,
  data,
  enabled,
  selected,
  selectedAppTools,
  selectedAppPlugins,
  selectedOnly,
  skills,
}: {
  readonly appTools: readonly InstallationCatalogItem[];
  readonly board: boolean;
  readonly catalog: readonly InstallationCatalogItem[];
  readonly data: readonly EveCatalogItem[];
  readonly enabled: readonly string[];
  readonly selected: readonly string[];
  readonly selectedAppTools: readonly string[];
  readonly selectedAppPlugins: readonly string[];
  readonly selectedOnly: boolean;
  readonly skills: readonly EveCatalogItem[];
}) => {
  const visibleAppTools = appTools.filter(
    (item) =>
      !selectedOnly ||
      (item.definition?.kind === "plugin"
        ? selectedAppPlugins
        : selectedAppTools
      ).includes(catalogItemAddress(item))
  );
  const catalogItems = [
    ...data,
    ...portableModules
      .filter((module) => !data.some((item) => item.id === module.id))
      .map(({ id, title, description }) => ({
        ...selectedCapability(id),
        title,
        description,
        category: id.split("/")[0],
      })),
    ...portableChatjsCapabilities(catalog).filter(
      (item) =>
        !appTools.some(
          (app) =>
            app.address === undefined && item.id === `@chatjs/${app.name}`
        )
    ),
    ...skills,
  ];
  const items = board
    ? boardCatalogItems(catalogItems, selected)
    : [
        ...catalogItems,
        ...[...new Set([...eveDefaultToolIds, ...selected])]
          .filter((id) => !catalogItems.some((item) => item.id === id))
          .map((id) =>
            eveDefaultToolIds.some((tool) => tool === id)
              ? {
                  ...selectedCapability(id),
                  title: id.slice("tool/".length).replaceAll("_", " "),
                  category: "tool",
                  description: "",
                  docs: "https://eve.dev/docs/concepts/built-in-tools",
                }
              : selectedCapability(id)
          ),
      ];
  const categories = new Map<string, string>(
    Object.entries({
      ...eveCategories,
      integration: "Integrations",
      instructions: "Instructions",
    })
  );
  for (const item of items) {
    if (!categories.has(item.category)) {
      categories.set(item.category, item.category);
    }
  }
  if (appTools.some((item) => item.definition?.kind === "plugin")) {
    categories.set("plugin", "Plugins");
  }
  const visible = items.filter(
    (item) =>
      enabled.includes(item.id) ||
      (!selectedOnly && eveCompositionIssue(item.id) === undefined)
  );
  return [...categories]
    .map(([id, title]) => ({
      id,
      title,
      items: visible.filter((item) => item.category === id),
      appItems: visibleAppTools.filter(
        (item) =>
          (item.definition?.kind === "tool"
            ? (item.definition.agentCategory ?? "tool")
            : "plugin") === id
      ),
    }))
    .filter(
      (group) =>
        group.items.length > 0 ||
        group.appItems.length > 0 ||
        (group.id === "skill" && !selectedOnly)
    );
};

const AgentPresets = () => {
  const { ui, applyPreset, applyFactory } = useInstallation();
  return (
    <ConfigurationSection
      id="presets"
      prefix="agent"
      title="Agent presets"
      icon={<AgentCategoryIcon category="presets" />}
      description="Applying a preset replaces the previous preset’s tools and instructions. You can edit each choice below."
    >
      <div className="grid gap-3 md:grid-cols-3">
        {agentPresetIds.map((id) => (
          <Button
            key={id}
            variant="outline"
            className="h-auto flex-col items-start justify-start gap-1 p-4 text-left whitespace-normal"
            onClick={() => {
              applyPreset(id);
            }}
          >
            <span className="font-medium">{agentPresets[id].label}</span>
            <span className="text-muted-foreground text-sm leading-relaxed font-normal">
              {agentPresets[id].description}
            </span>
          </Button>
        ))}
      </div>
      {ui === "board" && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted-foreground flex-1 basis-64 text-sm leading-relaxed">
            Factory combines Coding with Board Search, development workflows and
            a sandbox. Repository access depends on the current Board thread.
          </p>
          <Button variant="outline" size="sm" onClick={applyFactory}>
            Apply Factory template
          </Button>
        </div>
      )}
    </ConfigurationSection>
  );
};

export const EveCatalog = ({
  children,
  boardModel,
}: {
  readonly children?: ReactNode;
  readonly boardModel?: ReactNode;
}) => {
  const { ui } = useInstallation();

  const policy = capabilityPolicy(ui);
  const choices = useCatalogChoices();
  const {
    board,
    enabled,
    selectedCount: totalSelected,
    toggle,
    externalEveItems,
    externalRegistryUrls,
    unavailable,
    installation,
    update,
  } = choices;
  const selectedCount =
    totalSelected - enabled.filter((id) => id.startsWith("channel/")).length;
  const { data, error, isLoading, mutate } = useSWR<EveCatalogItem[], Error>(
    "/api/eve-catalog",
    fetchCatalog,
    { revalidateOnFocus: false, shouldRetryOnError: false }
  );
  const [skillInput, setSkillInput] = useState("");
  const [skillQuery, setSkillQuery] = useState("");
  const skills = useSWR<EveCatalogItem[], Error>(
    skillQuery.length >= 2
      ? `/api/skills-catalog?q=${encodeURIComponent(skillQuery)}`
      : null,
    fetchCatalog,
    { revalidateOnFocus: false, shouldRetryOnError: false }
  );
  const [selectedOnly, setSelectedOnly] = useState(false);
  const groups = agentGroups({
    ...choices,
    data: board ? (data ?? []) : [...(data ?? []), ...externalEveItems],
    skills: skills.data ?? [],
    selectedOnly,
  }).filter((group) => group.id !== "channel");
  return (
    <section aria-label="EVE catalog" className={categoryLayout}>
      <CategoryNavigation
        label="Agent categories"
        prefix="agent"
        sections={[
          {
            id: "presets",
            title: "Agent presets",
            icon: <AgentCategoryIcon category="presets" />,
          },
          ...(board
            ? [
                {
                  id: "model",
                  title: "Model",
                  icon: <AgentCategoryIcon category="model" />,
                },
              ]
            : [
                {
                  id: "registries",
                  title: "Registries",
                  icon: (
                    <Database
                      className="size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                  ),
                },
              ]),
          ...groups.map((group) => ({
            id: categoryAnchor(group.id),
            title: group.title,
            count: group.items.length + group.appItems.length,
            icon: (
              <AgentCategoryIcon
                category={group.id}
                className="size-3.5 shrink-0"
              />
            ),
          })),
          ...(ui === "chat"
            ? [
                {
                  id: "sandbox",
                  title: "Sandbox",
                  icon: (
                    <AgentCategoryIcon
                      category="sandbox"
                      className="size-3.5 shrink-0"
                    />
                  ),
                },
              ]
            : []),
        ]}
      >
        <Button
          variant={selectedOnly ? "secondary" : "ghost"}
          size="sm"
          className="shrink-0 lg:mt-4 lg:w-full lg:justify-start"
          aria-pressed={selectedOnly}
          onClick={(event) => {
            setSelectedOnly(!selectedOnly);
            event.currentTarget
              .closest('[data-testid="agent-scroll"]')
              ?.scrollTo({ top: 0 });
          }}
        >
          Selected · {selectedCount}
        </Button>
      </CategoryNavigation>
      <div className="min-w-0 space-y-7">
        <AgentPresets />
        {boardModel}
        {!board && installation && (
          <>
            <RegistrySourcesPanel />
            {unavailable.length > 0 && (
              <ConfigurationSection
                prefix="agent"
                id="unavailable"
                title="Unavailable selections"
              >
                <div className="grid gap-3 md:grid-cols-2">
                  {unavailable.map((item) => (
                    <CapabilityRow
                      key={item.address}
                      title={item.title}
                      visualId={item.address}
                      category={item.kind}
                      description="Registry metadata is unavailable. Uncheck this item to remove it."
                      source={item.source}
                      registryUrl={item.registryUrl}
                      controlId={`unavailable-${item.address}`}
                      controlLabel={`Unavailable registry item: ${item.address}`}
                      checked
                      onCheckedChange={() => {
                        update({
                          ...installation,
                          [item.key]: installation[item.key].filter(
                            (address) => address !== item.address
                          ),
                        });
                      }}
                    />
                  ))}
                </div>
              </ConfigurationSection>
            )}
          </>
        )}
        {isLoading && (
          <output className="text-muted-foreground text-sm">
            Loading EVE catalog…
          </output>
        )}
        {error !== undefined && (
          <div
            role="alert"
            className="border-destructive/25 bg-destructive/5 space-y-2 rounded-lg border p-4 text-sm"
          >
            <p>
              EVE’s catalog could not be loaded. Your selections are preserved.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void mutate();
              }}
            >
              Retry catalog
            </Button>
          </div>
        )}
        {selectedOnly && selectedCount === 0 && (
          <p className="text-muted-foreground rounded-lg border border-dashed p-6 text-center text-sm">
            No capabilities selected yet.
          </p>
        )}
        <div
          data-testid="capability-list"
          className="space-y-7 [&>section]:scroll-mt-20 [&>section]:lg:scroll-mt-6"
        >
          {groups.map((group) => (
            <ConfigurationSection
              key={group.id}
              prefix="agent"
              id={categoryAnchor(group.id)}
              title={group.title}
              icon={<AgentCategoryIcon category={group.id} />}
            >
              {group.id === "channel" && (
                <p className="text-muted-foreground mb-3 text-xs leading-5">
                  {board
                    ? "Factory uses Board for replies and follow-ups. Optional channels connect directly to Eve."
                    : "Web chat provided by ChatJS."}
                </p>
              )}
              {board && group.id === "connection" && (
                <p className="text-muted-foreground mb-3 text-xs leading-5">
                  Board-triggered turns use a service identity. Connections that
                  default to per-user OAuth need app-scoped credentials where
                  supported, or a channel that authenticates a user.
                </p>
              )}
              {group.id === "instrumentation" && (
                <p className="text-muted-foreground mb-3 text-xs leading-5">
                  <a
                    href="https://eve.dev/docs/observability/agent-runs"
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-4"
                  >
                    Vercel Agent Runs
                  </a>{" "}
                  is automatic on Preview and Production when trace sampling is
                  enabled.
                </p>
              )}
              {group.id === "skill" && !selectedOnly && (
                <div className="mb-3 space-y-2">
                  <form
                    className="flex gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (skillInput.trim().length >= 2) {
                        setSkillQuery(skillInput.trim());
                      }
                    }}
                  >
                    <Input
                      aria-label="Search skills.sh"
                      placeholder="Search skills.sh…"
                      value={skillInput}
                      onChange={(event) => {
                        setSkillInput(event.target.value);
                      }}
                    />
                    <Button
                      type="submit"
                      variant="outline"
                      disabled={skillInput.trim().length < 2}
                    >
                      Search skills
                    </Button>
                  </form>
                  {skills.isLoading && (
                    <output className="text-muted-foreground block text-xs">
                      Searching skills.sh…
                    </output>
                  )}
                  {skills.error !== undefined && (
                    <p role="alert" className="text-sm">
                      Could not search skills.sh.{" "}
                      <Button
                        variant="link"
                        onClick={() => {
                          void skills.mutate();
                        }}
                      >
                        Retry skills search
                      </Button>
                    </p>
                  )}
                  {skills.data?.length === 0 && (
                    <p className="text-muted-foreground text-xs">
                      No skills found. Try another search.
                    </p>
                  )}
                </div>
              )}
              {group.id === "memory" && (
                <p className="text-muted-foreground mb-3 text-xs">
                  {board
                    ? "Memory providers manage retention independently of Board threads."
                    : "Deleting a chat does not automatically delete provider memory."}
                </p>
              )}
              <div className="grid gap-3 md:grid-cols-2">
                {group.appItems.length > 0 && (
                  <FeatureChoices
                    items={group.appItems}
                    compact
                    className="contents"
                  />
                )}
                {group.items.map((item) => {
                  const issue =
                    policy.classify(item.id).issue ??
                    policy.dependencyIssue(item.id, enabled);
                  return (
                    <CapabilityRow
                      key={item.id}
                      title={item.title}
                      visualId={item.id}
                      category={item.category}
                      description={item.description}
                      source={item.source}
                      registryUrl={externalRegistryUrls.get(item.id)}
                      requiresChatJS={item.requiresChatJS}
                      docs={item.docs}
                      reason={issue}
                      testId={`eve-${item.id}`}
                      controlId={`capability-${item.id}`}
                      controlLabel={`${item.title} (${item.id})`}
                      checked={enabled.includes(item.id)}
                      disabled={board && issue !== undefined}
                      onCheckedChange={(checked) => {
                        toggle(item.id, checked);
                      }}
                    />
                  );
                })}
              </div>
            </ConfigurationSection>
          ))}
        </div>
        {!board && <RegistryCapabilityForm />}
        {children}
      </div>
    </section>
  );
};
