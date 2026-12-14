"use client";

import { Info, Puzzle } from "lucide-react";
import { hasPluginEntry } from "../../../../packages/registry/plugin-entry";
import { pluginIcons } from "./plugin-icons";
import {
  catalogItemAddress,
  matchesCatalogItem,
} from "../../../../packages/registry/installation-catalog";
import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import { Checkbox } from "@/vendor/shadcn-create/styles/base-nova/ui/checkbox";

import { FieldLabel } from "@/vendor/shadcn-create/styles/base-nova/ui/field";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverDescription,
} from "@/vendor/shadcn-create/styles/base-nova/ui/popover";
import { SetupTile, setupTileGrid, setupTileControl } from "./setup-tile";
import { SetupProviderMark } from "./setup-provider-mark";
import { CapabilityRow } from "./capability-row";
import type { InstallationSelection } from "../../../../packages/registry/installation";
import { useInstallation } from "./installation-provider";
import { setupActions } from "./setup-guidance";
import type { ConfigureSetup } from "./setup-guidance";
import { pluginPreviewLabel } from "./preview-capabilities";

const requiresChatjs = (
  definition: InstallationCatalogItem["definition"]
): boolean =>
  definition?.kind === "plugin" ||
  (definition?.kind === "tool" &&
    (definition.requiresChatJS ?? definition.native === undefined));

const toolBadge = (definition: InstallationCatalogItem["definition"]) =>
  definition?.kind === "tool" && definition.agentCategory !== undefined
    ? "ChatJS"
    : undefined;

const capabilityCategory = (
  definition: InstallationCatalogItem["definition"]
) =>
  definition?.kind === "tool" ? (definition.agentCategory ?? "tool") : "plugin";

const CompactFeatureChoice = ({
  item,
  control,
  dependency,
}: {
  readonly item: InstallationCatalogItem;
  readonly control: {
    id: string;
    checked: boolean;
    disabled: boolean;
    handleCheckedChange: (checked: boolean) => void;
  };
  readonly dependency: string | null;
}) => (
  <CapabilityRow
    title={item.title}
    visualId={item.address ?? `@chatjs/${item.name}`}
    category={capabilityCategory(item.definition)}
    description={item.description}
    source={item.source ?? "ChatJS"}
    badge={toolBadge(item.definition)}
    registryUrl={item.registryUrl}
    requiresChatJS={
      item.address === undefined
        ? requiresChatjs(item.definition)
        : item.definition?.kind === "tool" &&
          item.definition.requiresChatJS === true
    }
    docs={item.docs}
    controlId={control.id}
    controlLabel={
      item.source === undefined ? item.title : `${item.title} (${item.source})`
    }
    checked={control.checked}
    disabled={control.disabled}
    onCheckedChange={control.handleCheckedChange}
    details={dependency === null ? undefined : <p>{dependency}</p>}
  />
);

const FeatureIcon = ({
  definition,
}: {
  readonly definition: InstallationCatalogItem["definition"];
}) => {
  const Icon =
    definition?.kind === "plugin"
      ? (pluginIcons[definition.id] ?? Puzzle)
      : undefined;
  return Icon === undefined ? null : (
    <Icon
      aria-hidden="true"
      className="text-muted-foreground size-4 shrink-0"
    />
  );
};

const setupCaptions: Readonly<Record<string, string>> = {
  desktop: "Desktop app",
};

const useFeatureSelection = (
  onSelectionChange?: (selection: InstallationSelection) => void
) => {
  const { installation, resolution, update, ui, boardSearch, setBoardSearch } =
    useInstallation();
  const applySelection = onSelectionChange ?? update;
  return function readSelection(
    item: InstallationCatalogItem,
    key: "plugins" | "tools",
    id: string
  ) {
    if (
      ui === "board" &&
      item.definition?.kind === "plugin" &&
      item.definition.requiresHost === "thread-search"
    ) {
      return {
        checked: boardSearch,
        disabled: false,
        actions: [],
        description: item.description,
        previewLabel: null,
        dependency: null,
        onCheckedChange: setBoardSearch,
      };
    }
    if (!installation || !resolution) {
      return null;
    }
    const address = catalogItemAddress(item);
    const checked = resolution.selection[key].includes(address);
    const requiredBy = resolution.reasons[item.address ?? item.name] ?? [];
    const isThisItem = (source: string) => matchesCatalogItem(item, source);
    const { definition } = item;
    return {
      checked,
      disabled: !installation[key].some(isThisItem) && requiredBy.length > 0,
      actions: checked
        ? setupActions(
            resolution.issues.filter((issue) =>
              issue.startsWith(`${id} requires`)
            )
          )
        : [],
      description: item.description,
      previewLabel:
        definition?.kind === "plugin"
          ? pluginPreviewLabel(
              id,
              hasPluginEntry(definition, "chat-ui.ts") ||
                hasPluginEntry(definition, "layout-ui.ts")
            )
          : "Tool examples",
      dependency: requiredBy.length
        ? `Required by ${requiredBy.join(", ")}`
        : null,
      onCheckedChange: (selected: boolean) => {
        applySelection({
          ...installation,
          [key]: selected
            ? [...installation[key], address]
            : installation[key].filter((value) => !isThisItem(value)),
        });
      },
    };
  };
};

export const FeatureChoices = ({
  items,
  className,
  cards = false,
  compact = false,
  idPrefix = "",
  descriptions = false,
  onSelectionChange,
  onConfigureSetup,
}: {
  readonly items: readonly InstallationCatalogItem[];
  readonly className?: string;
  readonly cards?: boolean;
  readonly compact?: boolean;
  readonly idPrefix?: string;
  readonly descriptions?: boolean;
  readonly onSelectionChange?: (selection: InstallationSelection) => void;
  readonly onConfigureSetup?: ConfigureSetup;
}) => {
  const readSelection = useFeatureSelection(onSelectionChange);
  const gridClass = compact ? "grid gap-3 md:grid-cols-2" : setupTileGrid;
  return (
    <div className={className ?? (cards || compact ? gridClass : "divide-y")}>
      {items.map((item) => {
        const { definition } = item;
        if (definition?.kind !== "plugin" && definition?.kind !== "tool") {
          return null;
        }
        const key = definition.kind === "plugin" ? "plugins" : "tools";
        const { id } = definition;
        const icon = <FeatureIcon definition={definition} />;
        const selection = readSelection(item, key, id);
        if (selection === null) {
          return null;
        }
        const {
          description,
          dependency,
          previewLabel,
          actions,
          checked,
          disabled,
          onCheckedChange,
        } = selection;
        const control = {
          id: `${idPrefix}feature-${compact ? "agent-" : ""}${item.address ?? item.name}`,
          "aria-label": item.title,
          checked,
          disabled,
          onCheckedChange,
        };
        const details = (
          <Popover>
            <PopoverTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className={
                    cards
                      ? "text-muted-foreground absolute end-2.5 bottom-1.5 size-7"
                      : "text-muted-foreground relative size-7"
                  }
                />
              }
              aria-label={`About ${item.title}`}
            >
              <Info className="size-3.5" />
            </PopoverTrigger>
            <PopoverContent side="right" className="w-64">
              <PopoverHeader>
                <PopoverTitle>{item.title}</PopoverTitle>
                <PopoverDescription>{description}</PopoverDescription>
              </PopoverHeader>
              {dependency !== null && <p className="text-xs">{dependency}</p>}
              <p className="text-muted-foreground text-xs">{previewLabel}</p>
            </PopoverContent>
          </Popover>
        );
        if (compact) {
          return (
            <CompactFeatureChoice
              key={item.address ?? item.name}
              item={{ ...item, description }}
              control={{ ...control, handleCheckedChange: onCheckedChange }}
              dependency={dependency}
            />
          );
        }
        if (cards) {
          return (
            <SetupTile
              key={item.address ?? item.name}
              title={item.title}
              caption={setupCaptions[id] ?? "Optional feature"}
              controlId={control.id}
              visual={<SetupProviderMark icon={item.icon} />}
              control={<Checkbox {...control} className={setupTileControl} />}
              action={details}
            />
          );
        }
        return (
          <div
            key={item.address ?? item.name}
            className="create-choice create-plugin-choice"
            data-selected={checked}
          >
            <div className="min-w-0 flex-1">
              <FieldLabel
                htmlFor={control.id}
                className="items-center text-sm font-medium after:absolute after:inset-0 after:cursor-pointer"
              >
                {icon}
                {item.title}
              </FieldLabel>
              <p
                hidden={!descriptions}
                className="create-plugin-description"
                id={`${control.id}-description`}
              >
                {description}
              </p>
              {onConfigureSetup &&
                actions.map((action) => (
                  <Button
                    key={action.destination}
                    variant="link"
                    size="sm"
                    className="relative h-auto justify-start p-0 text-xs"
                    onClick={() => {
                      onConfigureSetup(action.destination);
                    }}
                  >
                    {action.label}
                  </Button>
                ))}
            </div>
            {details}
            <Checkbox
              {...control}
              aria-describedby={
                descriptions ? `${control.id}-description` : undefined
              }
            />
          </div>
        );
      })}
    </div>
  );
};
