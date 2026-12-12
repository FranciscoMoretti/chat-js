"use client";

import { ArrowRight, Network } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { CapabilityVisual } from "@/components/create-preview/capability-visual";
import { useInstallation } from "@/components/create-preview/installation-provider";
import {
  boardCatalogItems,
  fetchCatalog,
  useCatalogChoices,
} from "./catalog-choices";
import { factoryCapabilityIssue } from "@/components/create-factory-agent";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { Input } from "@/vendor/shadcn-create/styles/base-nova/ui/input";
import { Checkbox } from "@/vendor/shadcn-create/styles/base-nova/ui/checkbox";
import { eveCompositionIssue } from "../../../../packages/registry/eve-catalog";

const builtInChannels = [
  { id: "channel/slack", title: "Slack" },
  { id: "channel/teams", title: "Microsoft Teams" },
  { id: "channel/whatsapp", title: "WhatsApp" },
];

const channelDirectory = (
  catalog: Awaited<ReturnType<typeof fetchCatalog>>,
  selected: ReadonlySet<string>
) => {
  const known = new Map(builtInChannels.map((item) => [item.id, item]));
  for (const item of catalog) {
    if (
      item.category === "channel" &&
      !known.has(item.id) &&
      (selected.has(item.id) ||
        (eveCompositionIssue(item.id) === undefined &&
          item.id !== "channel/chat-sdk-whatsapp"))
    ) {
      known.set(item.id, item);
    }
  }
  for (const id of selected) {
    if (id.startsWith("channel/") && !known.has(id)) {
      known.set(id, { id, title: id.slice("channel/".length) });
    }
  }
  return [...known.values()];
};
export const SelectedChannels = ({
  ids,
  onEdit,
}: {
  readonly ids: ReadonlySet<string>;
  readonly onEdit: () => void;
}) => {
  const { ui, externalEveItems } = useInstallation();
  const { data } = useSWR("/api/eve-catalog", fetchCatalog);
  const directory = channelDirectory(
    [...(data ?? []), ...externalEveItems],
    ids
  );
  const names = [...ids].map(
    (id) =>
      directory.find((item) => item.id === id)?.title ??
      id.slice("channel/".length)
  );
  return (
    <section
      aria-label="Selected channels"
      className={
        ui === "none"
          ? "flex flex-col items-start gap-3 border-t p-4"
          : "flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t p-4"
      }
    >
      <p className="text-sm">
        <span className="font-semibold">Selected channels</span>
        <span className="text-muted-foreground">
          {" "}
          · {names.join(", ") || "None selected"}
        </span>
      </p>
      <Button
        variant={ui === "none" ? "default" : "link"}
        className={ui === "none" ? undefined : "h-auto p-0"}
        onClick={onEdit}
      >
        {ui === "none" ? "Choose messaging channels" : "Edit channels"}
        <ArrowRight aria-hidden="true" />
      </Button>
    </section>
  );
};

export const Channels = () => {
  const { ui, channels } = useInstallation();
  const { enabled, toggle, externalEveItems } = useCatalogChoices();
  const { data, error, mutate } = useSWR<
    Awaited<ReturnType<typeof fetchCatalog>>,
    Error
  >("/api/eve-catalog", fetchCatalog);
  const [search, setSearch] = useState("");
  const rows = channelDirectory(
    ui === "board"
      ? boardCatalogItems(data ?? [], enabled)
      : [...(data ?? []), ...externalEveItems],
    new Set(enabled)
  );
  const query = search.trim().toLowerCase();
  const visible = rows.filter((item) =>
    [item.title.toLowerCase(), item.id].some((value) => value.includes(query))
  );
  return (
    <section
      className="builder-channel-section"
      aria-label="Messaging channels"
    >
      <div className="builder-section-title">
        <Network size={15} />
        <h1>Channels</h1>
      </div>
      <p>Choose where people can reach your agent.</p>
      <Input
        className="create-search"
        type="search"
        aria-label="Find a channel"
        placeholder="Find a channel…"
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
        }}
      />
      <div className="builder-channel-list">
        {visible.map((item) => {
          const issue =
            ui === "board" &&
            !builtInChannels.some((built) => built.id === item.id)
              ? factoryCapabilityIssue(item.id)
              : undefined;
          return (
            <label
              key={item.id}
              data-testid={`eve-${item.id}`}
              className="builder-channel create-choice"
              title={issue}
            >
              <CapabilityVisual id={item.id} category="channel" />
              <span>
                {item.title}
                {issue !== undefined && <small>{issue}</small>}
              </span>
              <Checkbox
                aria-label={item.title}
                checked={enabled.includes(item.id)}
                disabled={Boolean(issue)}
                onCheckedChange={(checked) => {
                  toggle(item.id, checked);
                }}
              />
            </label>
          );
        })}
      </div>
      {visible.length === 0 && <p>No matching channels.</p>}
      {error !== undefined && (
        <button
          type="button"
          className="builder-more"
          onClick={() => {
            void mutate();
          }}
        >
          Reload channel catalog
        </button>
      )}
      {ui === "board" && (
        <p className="builder-note">
          {channels.includes("slack")
            ? "EVE replies directly in Slack. Board’s Slack sync is off."
            : "Select Slack for direct EVE replies. You can also connect Slack through Board sync after setup."}
        </p>
      )}
    </section>
  );
};
