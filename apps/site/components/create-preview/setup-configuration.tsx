"use client";
import { ChoiceSearch } from "./choice-search";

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
import { CategoryNavigation } from "./category-navigation";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
} from "@/vendor/shadcn-create/styles/base-nova/ui/popover";
import { databaseRequirement } from "./setup-guidance";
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
  factoryHostingChoices,
  factoryHostingOptions,
  managedBoardStorage,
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

const [gateway, fileStorage] = providers;

const ProviderTile = ({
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
  const { catalog, ui, boardHosting } = useInstallation();
  const { value, select } = useProviderSelection(kind);
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const disk =
    kind === "storage" && ui === "board" && boardHosting === "self-hosted";
  const choices = registryChoices(catalog, kind).map((choice) =>
    disk && choice.value === "memory"
      ? {
          ...choice,
          label: "Private disk",
          hint: "Store files in a private directory on your server.",
        }
      : choice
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
            caption={
              disk && choice.value === "memory"
                ? "Local volume"
                : (providerCaptions[choice.value] ?? title)
            }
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
      description={
        board
          ? "Board uses your ChatJS sign-in. Choose at least one provider for the app."
          : "Choose at least one sign-in provider."
      }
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

const FactoryHostingSetup = () => {
  const { boardHosting, setBoardHosting } = useInstallation();
  return (
    <div>
      <h3 className="mb-3 text-sm font-medium">Hosting</h3>
      <RadioGroup
        aria-label="Hosting"
        value={boardHosting}
        className={setupTileGrid}
        onValueChange={(value) => {
          const choice = factoryHostingOptions.find((id) => id === value);
          if (choice) {
            setBoardHosting(choice);
          }
        }}
      >
        {factoryHostingOptions.map((value) => {
          const { label, caption, icon } = factoryHostingChoices[value];
          return (
            <ProviderTile
              key={value}
              id={`board-hosting-${value}`}
              value={value}
              title={label}
              caption={caption}
              icon={icon}
            />
          );
        })}
      </RadioGroup>
      <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
        {boardHosting === "self-hosted"
          ? "Run Factory on your own host with Postgres and Docker."
          : "Deploy Factory on Vercel. ChatJS accounts control access to the Board."}
      </p>
    </div>
  );
};

const FactoryInfrastructure = () => {
  const { boardBackend, setBoardBackend, boardHosting } = useInstallation();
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
              disabled={boardHosting === "self-hosted" && value === "managed"}
              value={value}
              title={label}
              caption={caption}
              icon={icon}
            />
          );
        })}
      </RadioGroup>
      <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
        {boardHosting === "self-hosted"
          ? "Postgres stores Board data and pending schedules."
          : selected.description}
      </p>
    </div>
  );
};

const FileStorageSetup = () => {
  const { ui, boardBackend, boardHosting, factoryStorage } = useInstallation();
  const board = ui === "board";
  const managed = board && boardBackend === "managed";
  const boardDescription = managed
    ? `${managedBoardStorage}.`
    : "Choose a Files SDK provider for private Board files.";
  const description = board ? boardDescription : fileStorage.description;
  const localStorageNote =
    boardHosting === "self-hosted"
      ? "Use a persistent volume for Board files."
      : "Use temporary storage for local development.";
  return (
    <div id="setup-storage" className="scroll-mt-20 lg:scroll-mt-6">
      <h3 className="text-sm font-medium">{fileStorage.label}</h3>
      <p className="text-muted-foreground mt-1 mb-3 text-sm">{description}</p>
      {!managed && (
        <>
          <ProviderChoices kind="storage" title={fileStorage.label} />
          <StorageOptions />
          {board && factoryStorage.selection.source !== "vercel-blob" && (
            <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
              {factoryStorage.selection.source === "memory"
                ? localStorageNote
                : "Board uploads up to 4 MiB per file with this provider."}
            </p>
          )}
        </>
      )}
    </div>
  );
};

const useSectionSummaries = () => {
  const { catalog, installation, resolution, ui, boardBackend } =
    useInstallation();
  const board = ui === "board";
  const { boardAuth, factoryGateway, factoryStorage, boardHosting } =
    useInstallation();
  const providerName = (
    kind: "gateway" | "storage",
    value: string | undefined
  ) =>
    registryChoices(catalog, kind).find((item) => item.value === value)?.label;
  const selected = resolution?.selection ?? installation;
  return {
    gateway: board
      ? factoryGateway.title
      : providerName("gateway", selected?.gateway),
    infrastructure: board
      ? [
          factoryHostingChoices[boardHosting].label,
          boardBackend === "managed"
            ? managedBoardStorage
            : factoryStorage.title,
        ].join(" · ")
      : providerName("storage", selected?.storage?.source ?? "memory"),
    auth: (board ? boardAuth : (selected?.auth ?? defaultAuthProviders))
      .map((id) => authTiles[id].title)
      .join(", "),
    platforms:
      selected?.plugins.includes(createCatalog.electron.pluginId) === true
        ? "Web · Desktop"
        : "Web",
  };
};

export const SetupConfiguration = () => {
  const { catalog, installation, resolution, ui, boardBackend } =
    useInstallation();
  const board = ui === "board";
  const database = databaseRequirement(board ? boardBackend : "chat");
  const sections = board ? factorySetupSections : setupSections;
  const summaries = useSectionSummaries();
  if (!board && !(installation && resolution)) {
    return <InvalidInstallation />;
  }
  return (
    <>
      <h1 className="sr-only">Set up your app.</h1>
      <CategoryNavigation
        label="Setup sections"
        prefix="setup"
        sections={sections.map(({ id, title, Icon }) => ({
          id,
          title,
          detail: summaries[id],
          icon: <Icon aria-hidden="true" className="size-3.5 shrink-0" />,
        }))}
      >
        <div className="min-w-0">
          <div className="space-y-7 [&>section]:scroll-mt-20 [&>section]:lg:scroll-mt-6">
            <Section
              id="gateway"
              title={createCatalog.gateway.menu.label}
              icon={<Cpu aria-hidden="true" className="size-4 shrink-0" />}
              description={gateway.description}
            >
              <ProviderChoices kind={gateway.source} title={gateway.label} />
            </Section>
            <Section
              id="infrastructure"
              title={createCatalog.storageProvider.menu.label}
              icon={<Boxes aria-hidden="true" className="size-4 shrink-0" />}
            >
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-medium">{database.title}</h3>
                  <p className="text-muted-foreground mt-1 text-sm">
                    {database.note}
                  </p>
                  <p className="text-muted-foreground mt-1 text-xs">
                    Set <code>DATABASE_URL</code> after installation.
                  </p>
                </div>
                {board && (
                  <>
                    <FactoryHostingSetup />
                    <FactoryInfrastructure />
                  </>
                )}
                <FileStorageSetup />
              </div>
            </Section>
            {!board &&
              setupPluginGroups.map(({ id, title, description, ids }) => (
                <Section
                  key={id}
                  id={id}
                  title={title}
                  description={description}
                  icon={
                    <Monitor aria-hidden="true" className="size-4 shrink-0" />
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
      </CategoryNavigation>
    </>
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
    factoryAgent,
    boardBackend,
    factoryGateway,
    factoryStorage,
  } = useInstallation();
  const board = ui === "board";
  const boardFileStorage =
    boardBackend === "managed" ? managedBoardStorage : factoryStorage.title;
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
                kind === "storage" ? boardFileStorage : factoryGateway.title;
              return (
                <div key={kind}>
                  <dt className="text-muted-foreground text-xs">{title}</dt>
                  <dd className="mt-1 truncate font-medium">
                    {board
                      ? boardProvider
                      : (item?.title ??
                        (kind === "gateway" ? "Choose a gateway" : "None"))}
                  </dd>
                </div>
              );
            })}
            <div>
              <dt className="text-muted-foreground text-xs">Database</dt>
              <dd className="mt-1 font-medium">PostgreSQL</dd>
            </div>
            {board && (
              <div>
                <dt className="text-muted-foreground text-xs">Board backend</dt>
                <dd className="mt-1 truncate font-medium">
                  {factoryBoardBackendChoices[boardBackend].label}
                </dd>
              </div>
            )}
            {!board && (
              <div className="flex items-center justify-between border-t pt-4">
                <dt>Plugins</dt>
                <dd className="tabular-nums">
                  {resolution?.selection.plugins.length}
                </dd>
              </div>
            )}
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
