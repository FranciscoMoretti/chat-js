"use client";

import { ListFilter, Layers } from "lucide-react";
import { CategoryNavigation } from "./category-navigation";

import { AgentCategoryIcon } from "./agent-category-icon";
import { CapabilityRow } from "./capability-row";
import { eveDefaultToolIds } from "../../../../packages/registry/agent-configuration";
import { FeatureChoices } from "./installation-choices";
import { ConfigurationSection } from "./configuration-section";
import { catalogItemAddress } from "../../../../packages/registry/installation-catalog";

import { portableChatjsCapabilities } from "../../../../packages/registry/chatjs-capabilities";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/vendor/shadcn-create/styles/base-nova/ui/dialog";
import { ChoiceSearch } from "./choice-search";
import { useInstallation } from "./installation-provider";
import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import {
  capabilityPolicy,
  portableModules,
} from "../../../../packages/registry/agent-capabilities";
import {
  agentPresetIds,
  agentPresets,
} from "../../../../packages/registry/agent-presets";

import {
  useCatalogChoices,
  fetchCatalog,
  boardCatalogItems,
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
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" aria-label="Agent presets" />
        }
      >
        <Layers aria-hidden="true" />
        Presets
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-auto">
        <DialogHeader>
          <DialogTitle>Agent presets</DialogTitle>
          <DialogDescription>
            Choose a starting point for your agent. This replaces the previous
            preset’s tools, skills and instructions. You can edit them
            afterwards.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {agentPresetIds.map((id) => (
            <Button
              key={id}
              variant="outline"
              className="h-auto flex-col items-start justify-start gap-1 p-3 text-left whitespace-normal"
              onClick={() => {
                applyPreset(id);
                setOpen(false);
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
          <div className="grid justify-items-start gap-2 border-t pt-4">
            <h3 className="text-sm font-medium">Board project template</h3>
            <p className="text-muted-foreground text-sm leading-relaxed">
              Factory combines Coding with Board Search, development workflows
              and a sandbox. Repository access depends on the current Board
              thread.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                applyFactory();
                setOpen(false);
              }}
            >
              Apply Factory template
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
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
  const channelCount = enabled.filter((id) => id.startsWith("channel/")).length;
  const selectedCount = totalSelected - channelCount;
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
  const [queries, setQueries] = useState(() => new Map<string, string>());
  const [selectedOnly, setSelectedOnly] = useState(false);
  const groups = agentGroups({
    ...choices,
    data: board ? (data ?? []) : [...(data ?? []), ...externalEveItems],
    skills: skills.data ?? [],
    selectedOnly,
  }).filter((group) => group.id !== "channel");
  return (
    <section aria-label="EVE catalog" className="h-full">
      <CategoryNavigation
        label="Agent categories"
        channelCount={channelCount}
        prefix="agent"
        headerAction={<AgentPresets />}
        sections={[
          ...(modelSection === undefined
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
          ...(ui === "none" || board
            ? []
            : [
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
              ]),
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
            <ListFilter aria-hidden="true" /> Selected · {selectedCount}
          </Button>
        }
      >
        <div className="min-w-0 space-y-7">
          {modelSection}
          {!board && installation && unavailable.length > 0 && (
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
          <div
            data-testid="capability-list"
            className="space-y-7 [&>section]:scroll-mt-20 [&>section]:lg:scroll-mt-6"
          >
            {groups.map((group) => {
              const input = queries.get(group.id) ?? "";
              const query = input.trim().toLowerCase();
              const match = (item: { title: string; description?: string }) =>
                !query ||
                [item.title, item.description].some(
                  (text) => text?.toLowerCase().includes(query) === true
                );
              const apps = group.appItems.filter(match);
              const items = group.items.filter(match);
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
                  {board && group.id === "connection" && (
                    <p className="text-muted-foreground mb-3 text-xs leading-5">
                      Board-triggered turns use a service identity. Connections
                      that default to per-user OAuth need app-scoped credentials
                      where supported, or a channel that authenticates a user.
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
                      {board
                        ? "Memory providers manage retention independently of Board threads."
                        : "Deleting a chat does not automatically delete provider memory."}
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
                  <div className="grid gap-3 md:grid-cols-2">
                    {apps.length > 0 && (
                      <FeatureChoices
                        items={apps}
                        compact
                        className="contents"
                      />
                    )}
                    {items.map((item) => {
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
              );
            })}
          </div>

          {children}
        </div>
      </CategoryNavigation>
    </section>
  );
};
