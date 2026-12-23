"use client";
import { restrictedAccessAvailable } from "../create-model";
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
import {
  applySetupPreset as presetSelection,
  setupPresets,
} from "../../../../packages/registry/setup-presets";

import { PresetActions } from "./preset-actions";
import { RadioGroup } from "@/vendor/shadcn-create/styles/base-nova/ui/radio-group";
import {
  databaseChoices,
  databaseProviders,
  hostingTargets,
  resolveInfrastructure,
} from "../../../../packages/registry/infrastructure";
import { hostingChoices } from "../create-interfaces";
import { CategoryNavigation } from "./category-navigation";
import { ConfigurationSection as Section } from "./configuration-section";
import {
  InvalidInstallation,
  InstallationChecklist,
} from "./installation-panel";
import { useInstallation } from "./installation-provider";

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
      {(restrictedAccessAvailable || installation.restrictAccess === true) && (
        <label className="mt-4 flex items-start gap-2.5 text-sm">
          <Checkbox
            className="mt-0.5"
            checked={installation.restrictAccess ?? false}
            aria-label={createCatalog.restrictAccess.label}
            onCheckedChange={(enabled) => {
              update({
                ...installation,
                restrictAccess: enabled ? true : undefined,
              });
            }}
          />
          <span className="grid gap-1">
            <span className="font-medium">
              {createCatalog.restrictAccess.label}
            </span>
            <span className="text-muted-foreground text-xs leading-relaxed">
              {installation.restrictAccess === true
                ? "Set AUTH_ALLOWED_DOMAINS or AUTH_ALLOWED_EMAILS in your server environment. Until then, nobody can sign in."
                : createCatalog.restrictAccess.description}
            </span>
          </span>
        </label>
      )}
    </>
  );
};

const BackendSetup = ({
  plan,
}: {
  plan: ReturnType<typeof resolveInfrastructure>;
}) => {
  const { setBackend } = useInstallation();
  const { backend, backendChoices } = plan;
  const selected = backendChoices.find((choice) => choice.value === backend);
  return (
    <div>
      <RadioGroup
        aria-label={plan.backendLabel}
        value={backend}
        className={setupTileGrid}
        onValueChange={(value) => {
          const choice = backendChoices.find(
            (option) => option.value === value && !option.disabled
          );
          if (choice) {
            setBackend(choice.value);
          }
        }}
      >
        {backendChoices.map(({ value, label, caption, disabled, managed }) => (
          <ProviderTile
            key={value}
            id={`backend-${value}`}
            disabled={disabled}
            value={value}
            title={label}
            caption={caption}
            icon={managed ? "setup/vercel" : "database"}
          />
        ))}
      </RadioGroup>
      <p className="text-muted-foreground mt-3 text-xs leading-relaxed">
        {plan.selfHosted
          ? "Postgres stores Board data and pending schedules."
          : selected?.description}
      </p>
    </div>
  );
};

const FileStorageSetup = ({
  plan,
}: {
  plan: ReturnType<typeof resolveInfrastructure>;
}) => {
  const { storage, backend } = plan;
  const { resolution } = useInstallation();
  if (storage === undefined) {
    return <p>{plan.includedStorage}.</p>;
  }

  const note = resolution?.descriptor.guidance?.storageNote?.(storage);
  return (
    <>
      <ProviderChoices kind="storage" title="File storage" />
      <StorageOptions />
      {storage === "fs" && !backend && (
        <p className="text-muted-foreground mt-2 text-xs">
          Use private disk for local development. Choose object storage for
          production.
        </p>
      )}
      {note !== undefined && (
        <p className="text-muted-foreground mt-3 text-xs">{note}</p>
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
  const { installation, applySetupPreset, catalog } = useInstallation();
  if (!installation) {
    return null;
  }
  const runtime = plan.web ? "web" : "worker";
  const details = (value: typeof plan) => ({
    Hosting: hostingChoices[value.target].label,
    Backend: value.backendChoices.find(
      (choice) => choice.value === value.backend
    )?.label,
    Workflows: workflowLabels[value.workflows],
    Database: value.database && databaseChoices[value.database].label,
    Files: value.includedStorage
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
          plan.backend && "managedBackend" in preset.description
            ? preset.description.managedBackend
            : preset.description[runtime],
        preview: () => {
          const before = details(plan);
          const after: Record<string, string | undefined> = details(
            resolveInfrastructure(presetSelection(installation, preset))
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
  const { backend } = plan;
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
    ...(backend
      ? [
          {
            id: "backend",
            title: plan.backendLabel,
            detail: plan.backendChoices.find(
              (choice) => choice.value === backend
            )?.label,
            icon: <Layers />,
            content: <BackendSetup plan={plan} />,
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
              ? databaseNote(plan)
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
    ...(storage !== undefined || plan.includedStorage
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
