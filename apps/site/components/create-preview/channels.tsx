"use client";

import { ArrowRight, Network } from "lucide-react";
import { useState } from "react";
import { useInstallation } from "./installation-provider";
import { useIntegrationCatalog, useCatalogChoices } from "./catalog-choices";
import { IntegrationChoices } from "./integration-choices";
import { matchesIntegration } from "./integration-catalog";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { ChoiceSearch } from "./choice-search";

export const SelectedChannels = ({
  onEdit,
}: {
  readonly onEdit: () => void;
}) => {
  const { ui } = useInstallation();
  const { selectedChannels } = useIntegrationCatalog();
  const names = selectedChannels.map((item) => item.title);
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
  const choices = useCatalogChoices();
  const { directory, error, isLoading, mutate } = useIntegrationCatalog();
  const [search, setSearch] = useState("");
  const visible = directory.filter((item) => matchesIntegration(item, search));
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
      <ChoiceSearch
        className="create-search"
        type="search"
        aria-label="Find a channel"
        placeholder="Find a channel…"
        value={search}
        onChange={(event) => {
          setSearch(event.target.value);
        }}
      />
      <IntegrationChoices items={visible} controls={choices} />
      {isLoading && (
        <output className="text-muted-foreground mt-3 block text-sm">
          Loading more channels…
        </output>
      )}
      {!isLoading && error === undefined && visible.length === 0 && (
        <p>No matching channels.</p>
      )}
      {error !== undefined && (
        <div
          className="mt-4 flex flex-wrap items-center gap-2 text-sm"
          role="alert"
        >
          <span className="text-muted-foreground">
            Couldn’t load the full channel catalog.
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              void mutate();
            }}
          >
            Reload channel catalog
          </Button>
        </div>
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
