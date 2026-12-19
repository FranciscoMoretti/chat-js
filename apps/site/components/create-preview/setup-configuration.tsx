"use client";
import { catalogItemAddress } from "../../../../packages/registry/installation-catalog";
import {
  Boxes,
  Database,
  HardDrive,
  KeyRound,
  Server,
  Workflow,
  ListChecks,
  Layers,
  Network,
} from "lucide-react";
import { Button } from "@/vendor/shadcn-create/styles/base-nova/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/vendor/shadcn-create/styles/base-nova/ui/dialog";
import { setupPresetChanges, setupPresets } from "../create-setup-presets";
import { resolveCreateProject } from "../create-project";
import { PresetActions } from "./preset-actions";
import { RadioGroup } from "@/vendor/shadcn-create/styles/base-nova/ui/radio-group";
import {
  databaseChoices,
  databaseProviders,
  hostingTargets,
  resolveInfrastructure,
} from "../../../../packages/registry/infrastructure";
import {
  hostingChoices,
  managedBoardStorage,
  boardBackendChoices,
} from "../create-interfaces";
import { CategoryNavigation } from "./category-navigation";
import { ConfigurationSection as Section } from "./configuration-section";
import {
  InvalidInstallation,
  InstallationChecklist,
} from "./installation-panel";
import { useInstallation } from "./installation-provider";
import { BoardInfrastructure } from "./board-infrastructure";
import {
  ProviderTile,
  ProviderChoices,
  StorageOptions,
} from "./provider-choices";
import { SetupTile, setupTileGrid } from "./setup-tile";
import { SetupProviderMark } from "./setup-provider-mark";
import { Checkbox } from "@/vendor/shadcn-create/styles/base-nova/ui/checkbox";
import { createCatalog } from "../../../../packages/registry/create-catalog";
import { authProviderLabels } from "../../../../packages/registry/installation";
import { SandboxConfiguration } from "./sandbox-configuration";
import { WorkerSetup } from "./worker-workspace";
import { databaseNote } from "./setup-guidance";

const HostingTargetSetup = () => {
  const { hostingTarget, setHostingTarget } = useInstallation();
  return (
    <div>
      <RadioGroup
        aria-label="Hosting"
        value={hostingTarget}
        className={setupTileGrid}
        onValueChange={(value) => {
          const choice = hostingTargets.find((id) => id === value);
          if (choice) {
            setHostingTarget(choice);
          }
        }}
      >
        {hostingTargets.map((value) => {
          const { label, caption, icon } = hostingChoices[value];
          return (
            <ProviderTile
              key={value}
              id={`hosting-${value}`}
              value={value}
              title={label}
              caption={caption}
              icon={icon}
            />
          );
        })}
      </RadioGroup>
      <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
        {hostingTarget === "self-hosted"
          ? "Run on a persistent Node.js server behind HTTPS."
          : "Deploy the project on Vercel. Configure credentials in project settings."}
      </p>
    </div>
  );
};

const authTitles = { google: "Google", github: "GitHub", vercel: "Vercel" };

const AuthenticationSetup = () => {
  const { installation, projectAuth, update } = useInstallation();
  if (!installation) {
    return null;
  }
  return (
    <>
      <fieldset
        aria-label="Sign-in methods"
        className="grid gap-3 @min-[660px]:grid-cols-3"
      >
        {createCatalog.auth.choices.map((provider) => {
          const checked = projectAuth.includes(provider);
          const id = `auth-${provider}`;
          return (
            <SetupTile
              key={provider}
              title={authTitles[provider]}
              controlId={id}
              visual={<SetupProviderMark icon={`setup/${provider}`} />}
              control={
                <Checkbox
                  id={id}
                  aria-label={authProviderLabels[provider]}
                  checked={checked}
                  disabled={checked && projectAuth.length === 1}
                  onCheckedChange={(enabled) => {
                    update({
                      ...installation,
                      auth: enabled
                        ? [...projectAuth, provider]
                        : projectAuth.filter((value) => value !== provider),
                    });
                  }}
                />
              }
            />
          );
        })}
      </fieldset>
      <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
        After installation, add a client ID and secret for each provider. See
        Requirements for the environment variables.
      </p>
    </>
  );
};

const FileStorageSetup = ({
  plan,
}: {
  plan: ReturnType<typeof resolveInfrastructure>;
}) => {
  const { storage, app } = plan;
  if (storage === undefined) {
    return <p>{managedBoardStorage}.</p>;
  }
  const board = app.kind === "board";
  return (
    <>
      <ProviderChoices kind="storage" title="File storage" />
      <StorageOptions />
      {storage === "fs" && !board && (
        <p className="text-muted-foreground mt-2 text-xs">
          Use private disk for local development. Choose object storage for
          production.
        </p>
      )}
      {board && !["memory", "vercel-blob", "fs"].includes(storage) && (
        <p className="text-muted-foreground mt-3 text-xs">
          Board uploads up to 4 MiB per file with this provider.
        </p>
      )}
    </>
  );
};

const workflowNotes = {
  local: "Keep .eve/.workflow-data on persistent disk and run one instance.",
  postgres:
    "Use a direct or session connection to PostgreSQL for workflow state and retries.",
  vercel:
    "Vercel runs deployed workflows. Local development runs on your machine.",
};
const WorkflowSetup = ({
  plan,
}: {
  readonly plan: ReturnType<typeof resolveInfrastructure>;
}) => {
  const { setWorkflows } = useInstallation();
  const { workflows } = plan;
  return (
    <>
      {plan.canChooseWorkflows && (
        <RadioGroup
          aria-label="Workflow storage"
          className={setupTileGrid}
          value={workflows}
          onValueChange={(value) => {
            if (value === "local" || value === "postgres") {
              setWorkflows(value === "local" ? "local" : "postgres");
            }
          }}
        >
          <ProviderTile
            id="workflow-local"
            value="local"
            title="Local disk"
            caption="Single process"
            icon="monitor"
          />
          <ProviderTile
            id="workflow-postgres"
            value="postgres"
            title="PostgreSQL"
            caption="Shared, durable execution"
            icon="database"
          />
        </RadioGroup>
      )}
      <p className="text-muted-foreground mt-3 text-sm">
        {workflowNotes[workflows]}
      </p>
    </>
  );
};
const workflowLabels = {
  local: "Local disk",
  postgres: "PostgreSQL",
  vercel: "Vercel",
};

const SetupPresets = ({
  plan,
}: {
  plan: ReturnType<typeof resolveInfrastructure>;
}) => {
  const { ui, installation, applySetupPreset, catalog, projectControls } =
    useInstallation();
  if (!installation) {
    return null;
  }
  const details = (value: typeof plan) => ({
    Hosting: hostingChoices[value.target].label,
    Backend:
      value.app.kind === "board"
        ? boardBackendChoices[value.app.backend].label
        : undefined,
    Workflows: workflowLabels[value.workflows],
    Database: value.database && databaseChoices[value.database].label,
    Files:
      value.app.kind === "board" && value.app.backend === "managed"
        ? "Included"
        : (catalog.find(
            (item) =>
              item.definition?.kind === "storage" &&
              catalogItemAddress(item) === value.storage
          )?.title ?? value.storage),
  });
  return (
    <PresetActions
      scope="setup"
      options={setupPresets.map((preset) => ({
        label: preset.label,
        description:
          preset.description[ui === "board" || ui === "none" ? ui : "chat"],
        preview: () => {
          const { selection, changes } = setupPresetChanges(
            installation,
            ui,
            preset
          );
          const before = details(plan);
          const after: Record<string, string | undefined> = details(
            resolveInfrastructure(
              resolveCreateProject(selection, ui, {
                ...projectControls,
                ...changes,
              }).selection
            )
          );
          return Object.entries(before).flatMap(([key, value]) =>
            value === after[key]
              ? []
              : [`${key} ${value ?? "None"} → ${after[key] ?? "None"}`]
          );
        },
        handleApply: () => {
          applySetupPreset(preset);
        },
      }))}
    />
  );
};

const SetupRequirements = ({ web }: { web: boolean }) => (
  <Dialog>
    <DialogTrigger
      render={
        <Button
          variant="ghost"
          size="sm"
          className="shrink-0"
          title="Requirements"
        />
      }
    >
      <ListChecks aria-hidden="true" />{" "}
      <span className="max-[360px]:sr-only">Requirements</span>
    </DialogTrigger>
    <DialogContent className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)] sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Requirements</DialogTitle>
        <DialogDescription>
          Follow <code>HOSTING.md</code> after installation. Add credentials
          locally or in your deployment environment.
        </DialogDescription>
      </DialogHeader>
      <div className="min-w-0 overflow-y-auto overscroll-contain border-t pt-4 wrap-anywhere">
        {web ? <InstallationChecklist /> : <WorkerSetup />}
      </div>
    </DialogContent>
  </Dialog>
);

export const SetupConfiguration = () => {
  const { installation, activeSelection, projectAuth, update, catalog } =
    useInstallation();
  if (!installation || !activeSelection) {
    return <InvalidInstallation />;
  }
  const plan = resolveInfrastructure(activeSelection);
  const { database, web, storage, workflows } = plan;
  const board = plan.app.kind === "board" ? plan.app.backend : undefined;
  const label = (kind: "storage" | "sandbox", id: string) =>
    catalog.find(
      (item) =>
        item.definition?.kind === kind && catalogItemAddress(item) === id
    )?.title ?? id;
  const sections = [
    {
      id: "hosting",
      title: "Hosting",
      detail: hostingChoices[plan.target].label,
      icon: <Server />,
      content: <HostingTargetSetup />,
    },
    ...(web
      ? [
          {
            id: "authentication",
            title: createCatalog.auth.label,
            icon: <KeyRound />,
            detail: projectAuth.map((id) => authTitles[id]).join(", "),
            description: "Choose at least one sign-in provider.",
            content: <AuthenticationSetup />,
          },
        ]
      : []),
    ...(board
      ? [
          {
            id: "board",
            title: "Board backend",
            detail: boardBackendChoices[board].label,
            icon: <Layers />,
            content: <BoardInfrastructure />,
          },
        ]
      : []),
    {
      id: "workflows",
      title: "Workflows",
      icon: <Workflow />,
      detail: workflowLabels[workflows],
      content: <WorkflowSetup plan={plan} />,
    },
    ...(database
      ? [
          {
            id: "database",
            title: "Database",
            icon: <Database />,
            detail: databaseChoices[database].label,
            description: web
              ? databaseNote(board ?? "chat")
              : "PostgreSQL stores workflow state for your EVE worker.",
            content: (
              <>
                <RadioGroup
                  aria-label="PostgreSQL provider"
                  value={database}
                  className={setupTileGrid}
                  onValueChange={(value) => {
                    const provider = databaseProviders.find(
                      (id) => id === value
                    );
                    if (provider) {
                      update({
                        ...installation,
                        hosting: {
                          ...installation.hosting,
                          target: plan.target,
                          database: provider,
                        },
                      });
                    }
                  }}
                >
                  {databaseProviders.map((id) => (
                    <ProviderTile
                      key={id}
                      id={`database-${id}`}
                      value={id}
                      title={databaseChoices[id].label}
                      caption="PostgreSQL"
                      icon="database"
                    />
                  ))}
                </RadioGroup>
                <p className="text-muted-foreground mt-3 text-sm">
                  {databaseChoices[database].note} Set{" "}
                  <code>{web ? "DATABASE_URL" : "WORKFLOW_POSTGRES_URL"}</code>{" "}
                  after installation.
                </p>
              </>
            ),
          },
        ]
      : []),
    ...(storage !== undefined || board === "managed"
      ? [
          {
            id: "storage",
            title: "File storage",
            icon: <HardDrive />,
            detail:
              storage === undefined ? "Included" : label("storage", storage),
            content: <FileStorageSetup plan={plan} />,
          },
        ]
      : []),
    ...(plan.sandbox
      ? [
          {
            id: "sandbox",
            title: "Sandbox",
            icon: <Boxes />,
            detail: label("sandbox", installation.sandbox ?? "default"),
            content: <SandboxConfiguration />,
          },
        ]
      : []),
    ...(plan.redis
      ? [
          {
            id: "cache",
            title: "Cache",
            icon: <Network />,
            detail: "Redis",
            content: (
              <p>
                WhatsApp requires persistent Redis. Set <code>REDIS_URL</code>{" "}
                after installation. Follow the instructions in CHANNELS.md.
              </p>
            ),
          },
        ]
      : []),
  ];
  return (
    <>
      <h1 className="sr-only">Set up your project</h1>
      <CategoryNavigation
        label="Setup sections"
        prefix="setup"
        headerAction={<SetupPresets plan={plan} />}
        action={<SetupRequirements web={web} />}
        sections={sections}
      >
        <div className="min-w-0">
          {sections.map((section) => (
            <Section
              key={section.id}
              id={section.id}
              title={section.title}
              description={
                "description" in section ? section.description : undefined
              }
            >
              {section.content}
            </Section>
          ))}
        </div>
      </CategoryNavigation>
    </>
  );
};
