"use client";

import { isBoardSync } from "../../../../packages/registry/project-plan";
import { ListFilter } from "lucide-react";
import { useWorkspaceNavigation } from "./workspace-navigation";
import { CategoryNavigation } from "./category-navigation";

import { AgentCategoryIcon } from "./agent-category-icon";
import { CapabilityRow } from "./capability-row";

import { IntegrationChoices } from "./integration-choices";
import { AgentSearch } from "./agent-search";
import { matchesIntegration } from "./integration-catalog";
import { ConfigurationSection } from "./configuration-section";
import { catalogItemAddress } from "../../../../packages/registry/installation-catalog";

import { useState } from "react";
import type { ReactNode } from "react";
import useSWR from "swr";
import {
  eveCategories,
  eveCompositionIssue,
  selectedCapability,
} from "../../../../packages/registry/eve-catalog";
import type { EveCatalogItem } from "../../../../packages/registry/eve-catalog";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { PresetActions } from "./preset-actions";
import { resolveAgentCapabilities } from "../../../../packages/registry/agent-capabilities";
import {
  applyFactoryTemplate,
  factoryProject,
} from "../../../../packages/registry/project-templates";

import { ChoiceSearch } from "./choice-search";
import { useInstallation } from "./installation-provider";
import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import {
  agentPresetIds,
  applyAgentPreset,
  agentPresets,
} from "../../../../packages/registry/agent-presets";

import {
  useCatalogChoices,
  useIntegrationCatalog,
  fetchCatalog,
} from "./catalog-choices";

const reservedAgentAnchors = new Set([
  "channels",
  "model",
  "registries",
  "sandbox",
  "unavailable",
]);
const categoryAnchor = (category: string) =>
  reservedAgentAnchors.has(category) ? `category:${category}` : category;

const agentGroups = ({
  appTools,
  policy,
  registryTools,
  data,
  enabled,
  selected,
  selectedAppTools,
  selectedAppPlugins,
  selectedOnly,
  skills,
}: {
  readonly appTools: readonly InstallationCatalogItem[];
  readonly policy: ReturnType<typeof useCatalogChoices>["policy"];
  readonly registryTools: boolean;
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
    ...data.filter(
      (item) =>
        !appTools.some(
          (app) =>
            app.address === undefined && item.id === `@chatjs/${app.name}`
        )
    ),
    ...skills,
  ];
  // Resolve missing selections only after adding portable tools and skills.
  // Channels, including unknown imported adapters, have their own directory.
  const items = catalogItems.filter(
    (item) => registryTools || item.requiresChatJS !== true
  );
  const available = new Set(items.map((item) => item.id));
  const defaults = policy.selectable;
  for (const id of new Set([...defaults, ...selected])) {
    if (available.has(id) || id.startsWith("channel/")) {
      continue;
    }
    const fallback = selectedCapability(id);
    items.push(
      defaults.some((tool) => tool === id)
        ? {
            ...fallback,
            title: id.slice("tool/".length).replaceAll("_", " "),
            category: "tool",
            description: "",
            docs: "https://eve.dev/docs/concepts/built-in-tools",
          }
        : fallback
    );
  }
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

const capabilityChanges = (
  before: readonly string[],
  after: readonly string[]
) => {
  const categories = [
    ["tool/", "Tools"],
    ["skill/", "Skills"],
    ["instructions/", "Instructions"],
    ["integration/", "Integrations"],
    ["@chatjs/deep-research", "Deep Research"],
  ];
  return categories.flatMap(([prefix, title]) => {
    const from = before.filter((item) => item.startsWith(prefix));
    const to = after.filter((item) => item.startsWith(prefix));
    if (from.length !== to.length) {
      return [`${title} ${from.length} → ${to.length}`];
    }
    return from.some((item) => !to.includes(item)) ? [`${title} updated`] : [];
  });
};

const AgentPresets = ({ enabled }: { enabled: readonly string[] }) => {
  const { ui, installation, applyPreset, applyFactory } = useInstallation();
  if (!installation) {
    return null;
  }
  const preview = (id: (typeof agentPresetIds)[number], factory = false) => {
    const project = factory
      ? applyFactoryTemplate(installation)
      : applyAgentPreset(installation, id);
    const next = resolveAgentCapabilities(ui, project).selected;
    return capabilityChanges(enabled, [...next]);
  };
  return (
    <PresetActions
      scope="agent"
      options={agentPresetIds.map((id) => ({
        ...agentPresets[id],
        preview: () => preview(id),
        handleApply: () => {
          applyPreset(id);
        },
      }))}
      template={
        ui === factoryProject.app.kind
          ? {
              label: "Apply Factory template",
              description:
                "Coding with Board Search, workflows and a sandbox. Repository access depends on the thread.",
              preview: () => preview("coding", true),
              handleApply: applyFactory,
            }
          : undefined
      }
    />
  );
};

const categoryDescriptions: Record<string, string> = {
  tool: "Choose which actions your agent can take.",
  connection: "Connect your agent to external services.",
  skill: "Add instructions for recurring tasks.",
  extension: "Choose additional capabilities for your agent.",
  memory: "Choose how your agent remembers past interactions.",
  instrumentation: "Choose where to send traces.",
};
export const EveCatalog = ({
  children,
  modelSection,
}: {
  readonly children?: ReactNode;
  readonly modelSection?: ReactNode;
}) => {
  const choices = useCatalogChoices();
  const { resolution } = useInstallation();
  const {
    descriptor,
    enabled,
    selectedCount: totalSelected,
    unavailable,
    installation,
    update,
  } = choices;
  const { connectionNote, memoryNote } = descriptor.guidance ?? {};
  const channelCount = enabled.filter((id) => id.startsWith("channel/")).length;
  const selectedCount = totalSelected - channelCount;
  const {
    items: catalogItems,
    directory,
    error,
    isLoading,
    mutate,
  } = useIntegrationCatalog();
  const [skillInput, setSkillInput] = useState("");
  const [skillQuery, setSkillQuery] = useState("");
  const skills = useSWR<EveCatalogItem[], Error>(
    skillQuery.length >= 2
      ? `/api/skills-catalog?q=${encodeURIComponent(skillQuery)}`
      : null,
    fetchCatalog,
    { revalidateOnFocus: false, shouldRetryOnError: false }
  );
  const [queries, setQueries] = useState(() => new Map<string, string>());
  const { selectedOnly, setSelectedOnly } = useWorkspaceNavigation();
  if (resolution?.infrastructure.channelOnly === true && installation) {
    const sync = catalogItems.filter((item) => isBoardSync(item.id));
    return (
      <CategoryNavigation
        label="Agent categories"
        prefix="agent"
        headerAction={null}
        action={null}
        sections={[
          {
            id: "model",
            title: "Connection",
            icon: <AgentCategoryIcon category="model" />,
          },
          {
            id: "integration",
            title: "Integrations",
            icon: <AgentCategoryIcon category="integration" />,
          },
        ]}
      >
        {modelSection}
        {resolution.workerItems.length > 0 && (
          <div className="space-y-2 text-sm">
            <p>
              These choices need a local worker. Switch back to keep them or
              remove them from Board.
            </p>
            <p className="text-muted-foreground break-words">
              {resolution.workerItems.join(", ")}
            </p>
            <Button
              variant="outline"
              onClick={() => {
                update({
                  ...installation,
                  channels: [],
                  eve: installation.eve?.filter(isBoardSync),
                  agent: undefined,
                });
              }}
            >
              Remove worker choices
            </Button>
          </div>
        )}
        <ConfigurationSection
          prefix="agent"
          id="integration"
          title="Integrations"
          description="Sync conversations into Board. The connected agent replies to mentions in Board."
        >
          <IntegrationChoices items={sync} controls={choices} />
        </ConfigurationSection>
        {children}
      </CategoryNavigation>
    );
  }
  const groupOptions = {
    ...choices,
    data: catalogItems,
    skills: skills.data ?? [],
  };
  const allGroups = agentGroups({
    ...groupOptions,
    selectedOnly: false,
  }).filter((group) => group.id !== "channel");
  const groups = selectedOnly
    ? agentGroups({ ...groupOptions, selectedOnly: true }).filter(
        (group) => group.id !== "channel"
      )
    : allGroups;
  return (
    <section aria-label="EVE catalog" className="h-full">
      <CategoryNavigation
        label="Agent categories"
        channelCount={channelCount}
        search={
          <AgentSearch
            groups={[
              ...allGroups,
              {
                title: "Channels",
                id: "channel",
                items: directory,
                appItems: [],
              },
            ]}
            controls={choices}
            loading={isLoading}
            failed={error !== undefined}
          />
        }
        prefix="agent"
        headerAction={<AgentPresets enabled={enabled} />}
        sections={[
          ...(selectedOnly || modelSection === undefined
            ? []
            : [
                {
                  id: "model",
                  title: "Model",
                  icon: <AgentCategoryIcon category="model" />,
                },
              ]),
          ...(unavailable.length > 0
            ? [
                {
                  id: "unavailable",
                  title: "Unavailable selections",
                  icon: <AgentCategoryIcon category="other" />,
                  count: unavailable.length,
                },
              ]
            : []),
          ...groups.map((group) => ({
            id: categoryAnchor(group.id),
            title: group.title,
            count:
              group.items.filter((item) => enabled.includes(item.id)).length +
              group.appItems.filter((item) =>
                (item.definition?.kind === "plugin"
                  ? choices.selectedAppPlugins
                  : choices.selectedAppTools
                ).includes(catalogItemAddress(item))
              ).length,
            icon: (
              <AgentCategoryIcon
                category={group.id}
                className="size-3.5 shrink-0"
              />
            ),
          })),
        ]}
        action={
          <Button
            variant={selectedOnly ? "secondary" : "ghost"}
            size="sm"
            className="shrink-0"
            title="Show only selected capabilities"
            aria-pressed={selectedOnly}
            onClick={(event) => {
              setSelectedOnly(!selectedOnly);
              event.currentTarget
                .closest(".create-settings-grid")
                ?.querySelector(".create-editor")
                ?.scrollTo({ top: 0 });
            }}
          >
            <ListFilter aria-hidden="true" />
            <span>
              <span className="max-[440px]:sr-only">Selected · </span>
              {selectedCount}
            </span>
          </Button>
        }
      >
        <div className="min-w-0">
          {!selectedOnly && modelSection}
          {installation && unavailable.length > 0 && (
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
                EVE’s catalog could not be loaded. Your selections are
                preserved.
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
          <div data-testid="capability-list">
            {groups.map((group) => {
              const input = queries.get(group.id) ?? "";
              const query = input.trim().toLowerCase();
              const apps = group.appItems.filter((item) =>
                matchesIntegration(item, query)
              );
              const items = group.items.filter((item) =>
                matchesIntegration(item, query)
              );
              return (
                <ConfigurationSection
                  key={group.id}
                  prefix="agent"
                  id={categoryAnchor(group.id)}
                  title={group.title}
                  icon={<AgentCategoryIcon category={group.id} />}
                  description={
                    Object.hasOwn(categoryDescriptions, group.id)
                      ? categoryDescriptions[group.id]
                      : undefined
                  }
                >
                  {connectionNote !== undefined &&
                    group.id === "connection" && (
                      <p className="text-muted-foreground mb-3 text-xs leading-5">
                        {connectionNote}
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
                      is automatic on Preview and Production when trace sampling
                      is enabled.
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
                        <ChoiceSearch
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
                      {!skillQuery && (
                        <p className="text-muted-foreground text-sm">
                          Search skills.sh by name or topic. Try “React” or
                          “accessibility”.
                        </p>
                      )}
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
                      {memoryNote ??
                        "Deleting a conversation does not automatically delete provider memory."}
                    </p>
                  )}
                  {group.id !== "skill" && (
                    <ChoiceSearch
                      type="search"
                      className="create-filter"
                      placeholder={`Search ${group.title.toLowerCase()}`}
                      aria-label={`Search ${group.title.toLowerCase()}`}
                      value={input}
                      onChange={(event) => {
                        const { value } = event.target;
                        setQueries((previous) =>
                          new Map(previous).set(group.id, value)
                        );
                      }}
                    />
                  )}
                  {query && apps.length + items.length === 0 && (
                    <output className="text-muted-foreground text-sm">
                      No matches. Try another search.
                    </output>
                  )}
                  <IntegrationChoices
                    items={items}
                    apps={apps}
                    controls={choices}
                  />
                </ConfigurationSection>
              );
            })}
          </div>

          {children}
        </div>
      </CategoryNavigation>
    </section>
  );
};
