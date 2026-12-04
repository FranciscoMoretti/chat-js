"use client";

import type { CreateIcon } from "../../../../packages/registry/create-icons";
import { storageFieldValue } from "../../../../packages/registry/storage-fields";
import {
  createCatalog,
  setupMenu,
  registryChoices,
  commonStorageIds,
  isCommonStorage,
} from "../../../../packages/registry/create-catalog";
import {
  authProviderLabels,
  defaultAuthProviders,
} from "../../../../packages/registry/installation";
import { Checkbox } from "@/vendor/shadcn-create/styles/base-nova/ui/checkbox";
import { SetupTile, setupTileGrid, setupTileControl } from "./setup-tile";
import { SetupProviderMark } from "./setup-provider-mark";
import { ConfigurationSection as Section } from "./configuration-section";
import { useState } from "react";
import { Boxes, Cpu, Monitor, ClipboardList, KeyRound } from "lucide-react";
import { CategoryNavigation, categoryLayout } from "./category-navigation";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
} from "@/vendor/shadcn-create/styles/base-nova/ui/popover";
import type { ConfigureSetup } from "./setup-guidance";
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
import {
  factoryBoardBackendChoices,
  factoryBoardBackends,
  factoryPluginIds,
} from "../create-interfaces";
import { FeatureChoices } from "./installation-choices";
import {
  choicesInGroup,
  setupPluginGroups,
} from "../../../../packages/registry/create-groups";
import {
  InstallationRequirements,
  InvalidInstallation,
} from "./installation-panel";

const providers = [
  createCatalog.gateway,
  createCatalog.storageProvider,
] as const;

const providerCaptions: Readonly<Record<string, string>> = {
  vercel: "Managed platform",
  openai: "Direct API",
  "openai-compatible": "Custom endpoint",
  openrouter: "Model routing",
  litellm: "Proxy gateway",
  "vercel-blob": "Managed storage",
  s3: "Object storage",
  r2: "S3-compatible",
  memory: "Temporary files",
};

const [gateway, ...infrastructure] = providers;

const ProviderTile = ({
  id,
  value,
  title,
  caption,
  icon,
}: Readonly<{
  id: string;
  value: string;
  title: string;
  caption: string;
  icon: CreateIcon;
}>) => (
  <SetupTile
    title={title}
    caption={caption}
    controlId={id}
    visual={<SetupProviderMark icon={icon} />}
    control={
      <RadioGroupItem
        id={id}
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
  } = useInstallation();
  if (ui === "board" && kind === "gateway") {
    return {
      value: factoryGateway.id,
      select: setFactoryGateway,
    };
  }
  const selected = resolution?.selection ?? installation;
  const selectedValue =
    kind === "storage" ? selected?.storage?.source : selected?.gateway;
  return {
    value: selectedValue ?? (kind === "gateway" ? "" : "memory"),
    select: (next: string) => {
      if (!installation) {
        return;
      }
      if (kind === "gateway") {
        update({ ...installation, gateway: next });
        return;
      }
      update({
        ...installation,
        storage: next === "memory" ? undefined : { source: next, options: {} },
      });
    },
  };
};

const ProviderChoices = ({
  kind,
  title,
}: {
  readonly kind: "gateway" | "storage";
  readonly title: string;
}) => {
  const { catalog } = useInstallation();
  const { value, select } = useProviderSelection(kind);
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const choices = registryChoices(catalog, kind);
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
        <Input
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
            caption={providerCaptions[choice.value] ?? title}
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

const StorageOptions = () => {
  const { catalog, installation, resolution, update } = useInstallation();
  const storage = catalog.find(
    (item) =>
      item.definition?.kind === "storage" &&
      item.definition.id === resolution?.selection.storage?.source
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
          const value = installation.storage?.options[key];
          return (
            <Field key={key}>
              <FieldLabel htmlFor={`storage-${key}`}>
                Storage {field.label}
                {field.optional === true ? " (optional)" : ""}
              </FieldLabel>
              <Input
                id={`storage-${key}`}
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
                        ...installation.storage?.options,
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

const setupIcons = {
  gateway: Cpu,
  infrastructure: Boxes,
  platforms: Monitor,
  auth: KeyRound,
};
const setupSections = setupMenu.map(({ value, label }) => ({
  id: value,
  title: label,
  Icon: setupIcons[value],
}));

const authTiles = {
  github: { title: "GitHub", icon: "setup/github" },
  google: { title: "Google", icon: "setup/google" },
  vercel: { title: "Vercel", icon: "setup/vercel" },
} satisfies Record<
  (typeof createCatalog.auth.choices)[number],
  { title: string; icon: CreateIcon }
>;

const AuthenticationSetup = () => {
  const { installation, ui, update, boardAuth, setBoardAuth } =
    useInstallation();
  if (ui === "chat" && !installation) {
    return null;
  }
  const board = ui === "board";
  const selected = board
    ? boardAuth
    : (installation?.auth ?? defaultAuthProviders);
  return (
    <Section
      id="auth"
      title={createCatalog.auth.label}
      description="Choose at least one sign-in provider."
      icon={<KeyRound aria-hidden="true" className="size-4" />}
    >
      <div className={setupTileGrid}>
        {createCatalog.auth.choices.map((provider) => {
          const checked = selected.includes(provider);
          const { title, icon } = authTiles[provider];
          const id = `auth-${provider}`;
          return (
            <SetupTile
              key={provider}
              title={title}
              caption="OAuth"
              controlId={id}
              visual={<SetupProviderMark icon={icon} />}
              control={
                <Checkbox
                  id={id}
                  nativeButton
                  render={
                    <button
                      aria-label={authProviderLabels[provider]}
                      type="button"
                    />
                  }
                  className={setupTileControl}
                  checked={checked}
                  disabled={checked && selected.length === 1}
                  onCheckedChange={(enabled) => {
                    const auth = enabled
                      ? [...selected, provider]
                      : selected.filter((choice) => choice !== provider);
                    if (board) {
                      setBoardAuth(auth);
                    } else if (installation) {
                      update({ ...installation, auth });
                    }
                  }}
                />
              }
            />
          );
        })}
      </div>
    </Section>
  );
};

const factorySetupSections = setupSections.filter(
  ({ id }) => id !== "platforms"
);

const FactoryInfrastructure = () => {
  const { boardBackend, setBoardBackend } = useInstallation();
  const selected = factoryBoardBackendChoices[boardBackend];
  return (
    <div>
      <h3 className="mb-3 text-sm font-medium">Board backend</h3>
      <RadioGroup
        aria-label="Board backend"
        value={boardBackend}
        className={setupTileGrid}
        onValueChange={(value) => {
          const choice = factoryBoardBackends.find((id) => id === value);
          if (choice) {
            setBoardBackend(choice);
          }
        }}
      >
        {factoryBoardBackends.map((value) => {
          const { label, caption, icon } = factoryBoardBackendChoices[value];
          return (
            <ProviderTile
              key={value}
              id={`board-backend-${value}`}
              value={value}
              title={label}
              caption={caption}
              icon={icon}
            />
          );
        })}
      </RadioGroup>
      <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
        {selected.description}
      </p>
    </div>
  );
};

export const SetupConfiguration = () => {
  const { catalog, installation, resolution, ui } = useInstallation();
  const board = ui === "board";
  const sections = board ? factorySetupSections : setupSections;
  return (
    <div
      className="h-full overflow-y-auto overscroll-contain"
      data-testid="setup-scroll"
    >
      <div className="mx-auto max-w-6xl space-y-8 px-5 py-6 sm:px-8 sm:py-10">
        <h1 className="text-2xl font-semibold tracking-tight">
          Set up your app.
        </h1>
        {board || (installation && resolution) ? (
          <div className={categoryLayout}>
            <CategoryNavigation
              label="Setup sections"
              prefix="setup"
              sections={sections.map(({ id, title, Icon }) => ({
                id,
                title,
                icon: <Icon aria-hidden="true" className="size-3.5 shrink-0" />,
              }))}
            />
            <div className="min-w-0">
              <div className="space-y-7 [&>section]:scroll-mt-20 [&>section]:lg:scroll-mt-6">
                <Section
                  id="gateway"
                  title={createCatalog.gateway.menu.label}
                  icon={<Cpu aria-hidden="true" className="size-4 shrink-0" />}
                  description={gateway.description}
                >
                  <ProviderChoices
                    kind={gateway.source}
                    title={gateway.label}
                  />
                </Section>
                <Section
                  id="infrastructure"
                  title={createCatalog.storageProvider.menu.label}
                  icon={
                    <Boxes aria-hidden="true" className="size-4 shrink-0" />
                  }
                  description={
                    board
                      ? "Choose where your Board stores conversations, tasks, and files."
                      : "Choose services for the capabilities you selected."
                  }
                >
                  {board ? (
                    <FactoryInfrastructure />
                  ) : (
                    <div className="space-y-6">
                      {infrastructure.map(
                        ({ source: kind, label: title, description }) => (
                          <div
                            key={kind}
                            id={`setup-${kind}`}
                            className="scroll-mt-20 lg:scroll-mt-6"
                          >
                            <h3 className="text-sm font-medium">{title}</h3>
                            <p className="text-muted-foreground mt-1 mb-3 text-sm">
                              {description}
                            </p>
                            <ProviderChoices kind={kind} title={title} />
                            {kind === "storage" && <StorageOptions />}
                          </div>
                        )
                      )}
                    </div>
                  )}
                </Section>
                {!board &&
                  setupPluginGroups.map(({ id, title, description, ids }) => (
                    <Section
                      key={id}
                      id={id}
                      title={title}
                      description={description}
                      icon={
                        <Monitor
                          aria-hidden="true"
                          className="size-4 shrink-0"
                        />
                      }
                    >
                      <FeatureChoices
                        items={choicesInGroup(
                          catalog.filter(
                            (item) => item.definition?.kind === "plugin"
                          ),
                          ids
                        )}
                        cards
                      />
                    </Section>
                  ))}
                <AuthenticationSetup />
              </div>
            </div>
          </div>
        ) : (
          <InvalidInstallation />
        )}
      </div>
    </div>
  );
};

export const SetupSummary = ({
  onConfigureSetup,
}: {
  readonly onConfigureSetup: ConfigureSetup;
}) => {
  const {
    catalog,
    installation,
    resolution,
    ui,
    factoryOptions,
    factoryAgent,
    boardBackend,
    factoryGateway,
  } = useInstallation();
  const board = ui === "board";
  const [open, setOpen] = useState(false);
  if (!board && (!installation || !resolution)) {
    return null;
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<Button variant="outline" size="sm" />}
        aria-label="Your app summary"
      >
        <ClipboardList aria-hidden="true" className="size-4" />
        <span className="hidden sm:inline">Your app</span>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="max-h-[calc(100svh-8rem)] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain p-4 motion-reduce:animate-none!"
      >
        <aside aria-label="Your app summary" className="flex flex-col gap-4">
          <PopoverHeader>
            <PopoverTitle>Your app</PopoverTitle>
          </PopoverHeader>
          <dl className="space-y-4 text-sm">
            {providers.map(({ source: kind, label: title }) => {
              const source =
                kind === "storage"
                  ? (resolution?.selection.storage?.source ?? "memory")
                  : resolution?.selection[kind];
              const item = catalog.find(
                (entry) =>
                  entry.definition?.kind === kind &&
                  entry.definition.id === source
              );
              const boardProvider =
                kind === "storage"
                  ? factoryBoardBackendChoices[boardBackend].label
                  : factoryGateway.title;
              return (
                <div key={kind}>
                  <dt className="text-muted-foreground text-xs">
                    {board && kind === "storage" ? "Board backend" : title}
                  </dt>
                  <dd className="mt-1 truncate font-medium">
                    {board
                      ? boardProvider
                      : (item?.title ??
                        (kind === "gateway" ? "Choose a gateway" : "None"))}
                  </dd>
                </div>
              );
            })}
            <div className="flex items-center justify-between border-t pt-4">
              <dt>Plugins</dt>
              <dd className="tabular-nums">
                {board
                  ? factoryPluginIds.filter((id) => factoryOptions[id]).length
                  : resolution?.selection.plugins.length}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt>Tools</dt>
              <dd className="tabular-nums">
                {board
                  ? factoryAgent.capabilities.length
                  : resolution?.selection.tools.length}
              </dd>
            </div>
          </dl>
          <div className="-mx-2">
            <InstallationRequirements
              onConfigureSetup={(destination) => {
                setOpen(false);
                onConfigureSetup(destination);
              }}
            />
          </div>
        </aside>
      </PopoverContent>
    </Popover>
  );
};
