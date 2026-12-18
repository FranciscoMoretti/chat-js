"use client";
import { ChoiceSearch } from "./choice-search";

import type { CreateIcon } from "../../../../packages/registry/create-icons";
import { storageFieldValue } from "../../../../packages/registry/storage-fields";
import {
  createCatalog,
  registryChoices,
  commonStorageIds,
  isCommonStorage,
} from "../../../../packages/registry/create-catalog";
import { SetupTile, setupTileGrid, setupTileControl } from "./setup-tile";
import { SetupProviderMark } from "./setup-provider-mark";
import { useState } from "react";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { Input } from "@/vendor/shadcn-create/styles/base-nova/ui/input";
import {
  RadioGroup,
  RadioGroupItem,
} from "@/vendor/shadcn-create/styles/base-nova/ui/radio-group";
import {
  Field,
  FieldLabel,
} from "@/vendor/shadcn-create/styles/base-nova/ui/field";
import { useInstallation } from "./installation-provider";

const providerCaptions: Readonly<Record<string, string>> = {
  vercel: "Managed platform",
  openai: "Direct API",
  "openai-compatible": "Custom endpoint",
  openrouter: "Model routing",
  litellm: "Proxy gateway",
  "vercel-blob": "Managed storage",
  s3: "Object storage",
  r2: "S3-compatible",
  fs: "Private volume",
  memory: "Temporary files",
};

export const ProviderTile = ({
  id,
  value,
  title,
  caption,
  icon,
  disabled,
}: Readonly<{
  id: string;
  value: string;
  title: string;
  caption: string;
  icon: CreateIcon;
  disabled?: boolean;
}>) => (
  <SetupTile
    title={title}
    caption={caption}
    controlId={id}
    visual={<SetupProviderMark icon={icon} />}
    control={
      <RadioGroupItem
        id={id}
        disabled={disabled}
        value={value}
        aria-label={title}
        className={setupTileControl}
      />
    }
  />
);

const useProviderSelection = (kind: "gateway" | "storage") => {
  const {
    installation,
    resolution,
    update,
    ui,
    factoryGateway,
    setFactoryGateway,
    factoryStorage,
  } = useInstallation();
  if (ui === "board" && kind === "gateway") {
    return {
      value: factoryGateway.id,
      select: setFactoryGateway,
    };
  }
  const selected = resolution?.selection ?? installation;
  const selectedStorage =
    ui === "board" ? factoryStorage.selection : selected?.storage;
  const selectedValue =
    kind === "storage" ? selectedStorage?.source : selected?.gateway;
  return {
    value: selectedValue ?? (kind === "gateway" ? "" : "memory"),
    select: (next: string) => {
      if (!installation) {
        return;
      }
      if (kind === "gateway") {
        update({
          ...installation,
          gateway: next,
          agent: installation.agent && {
            ...installation.agent,
            model: undefined,
          },
        });
        return;
      }
      update({
        ...installation,
        storage: { source: next, options: {} },
      });
    },
  };
};

export const ProviderChoices = ({
  kind,
  title,
}: {
  readonly kind: "gateway" | "storage";
  readonly title: string;
}) => {
  const { catalog, hostingTarget } = useInstallation();
  const { value, select } = useProviderSelection(kind);
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const choices = registryChoices(catalog, kind).filter(
    (choice) =>
      kind !== "storage" ||
      choice.value !== "fs" ||
      hostingTarget === "self-hosted"
  );
  const selectedDescription = choices.find(
    (choice) => choice.value === value
  )?.hint;
  // A compact starting set is presentation only; every catalog provider remains selectable.
  const hasMore =
    kind === "storage" && choices.length > commonStorageIds.length;
  const visibleChoices = choices.filter((choice) => {
    if (hasMore && !expanded) {
      return isCommonStorage(choice.value) || choice.value === value;
    }
    return `${choice.label} ${choice.hint}`
      .toLowerCase()
      .includes(query.toLowerCase());
  });
  return (
    <div>
      {hasMore && expanded && (
        <ChoiceSearch
          aria-label="Search storage providers"
          placeholder="Search storage providers…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
          className="mb-4"
        />
      )}
      <RadioGroup
        aria-label={title}
        value={value}
        className={setupTileGrid}
        onValueChange={(next) => {
          if (typeof next === "string" && next !== value) {
            select(next);
          }
        }}
      >
        {visibleChoices.map((choice) => (
          <ProviderTile
            key={choice.value}
            id={`${kind}-${choice.value}`}
            value={choice.value}
            title={choice.label}
            caption={choice.source ?? providerCaptions[choice.value] ?? title}
            icon={
              choice.icon ??
              (kind === "storage"
                ? createCatalog.storageProvider.icon
                : createCatalog.gateway.icon)
            }
          />
        ))}
      </RadioGroup>
      {selectedDescription !== undefined && selectedDescription !== "" && (
        <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
          {selectedDescription}
        </p>
      )}
      {visibleChoices.length === 0 && (
        <output className="text-muted-foreground block py-6 text-center text-sm">
          No providers match “{query}”.
        </output>
      )}
      {hasMore && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-3"
          onClick={() => {
            setExpanded(!expanded);
            setQuery("");
          }}
        >
          {expanded
            ? "Show fewer providers"
            : `Show all ${choices.length} providers`}
        </Button>
      )}
    </div>
  );
};

export const StorageOptions = () => {
  const { catalog, installation, resolution, update, ui, factoryStorage } =
    useInstallation();
  const selection =
    ui === "board" ? factoryStorage.selection : resolution?.selection.storage;
  const storage = catalog.find(
    (item) =>
      item.definition?.kind === "storage" &&
      item.definition.id === selection?.source
  )?.definition;
  if (
    !installation ||
    storage?.kind !== "storage" ||
    storage.configFields === undefined ||
    storage.configFields.length === 0
  ) {
    return null;
  }
  return (
    <div className="bg-muted/30 mt-4 rounded-xl border p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {storage.configFields.map((field) => {
          const { key } = field;
          const value = selection?.options[key];
          return (
            <Field key={key}>
              <FieldLabel htmlFor={`storage-${key}`}>
                Storage {field.label}
                {field.optional === true ? " (optional)" : ""}
              </FieldLabel>
              <Input
                id={`storage-${key}`}
                required={field.optional !== true}
                type={field.type === "port" ? "number" : "text"}
                value={
                  typeof value === "string" || typeof value === "number"
                    ? value
                    : ""
                }
                onChange={(event) => {
                  update({
                    ...installation,
                    storage: {
                      source: storage.id,
                      options: {
                        ...selection?.options,
                        [key]: storageFieldValue(field, event.target.value),
                      },
                    },
                  });
                }}
              />
            </Field>
          );
        })}
      </div>
      <p className="text-muted-foreground mt-3 text-xs">
        Public configuration only. Add credentials in your app’s environment
        after installation.
      </p>
    </div>
  );
};

export const ModelGateway = () => (
  <div id="agent-gateway" className="mb-5">
    <h3 className="mb-3 text-sm font-medium">{createCatalog.gateway.label}</h3>
    <ProviderChoices kind="gateway" title={createCatalog.gateway.label} />
  </div>
);
