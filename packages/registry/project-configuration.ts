import { z } from "zod";
import {
  applications,
  applicationIds,
  defaultPlugins,
  supportsDesktop,
} from "./applications";
import type { ApplicationId } from "./applications";
import { applicationModelIds } from "./define-application";
import { agentConfigurationSchema } from "./agent-configuration";
import { eveItemIdSchema } from "./eve-catalog";
import { capabilityPolicy } from "./agent-capabilities";
import { defaultProviders, createCatalog } from "./create-catalog";
import {
  defaultAuthProviders,
  maxEveItems,
  registryAddressSchema,
  selectionFields as fields,
} from "./installation";
import type { InstallationSelection } from "./installation";
import { hostingSchema, resolveInfrastructure } from "./infrastructure";
import type { HostingTarget, ProjectHosting } from "./infrastructure";

type App = NonNullable<InstallationSelection["app"]>;
type Backend = ReturnType<typeof resolveInfrastructure>["backend"];

// Explicit flag values are validated as supplied. Only omitted choices get defaults.
/** A connection changes how the web app reaches its worker, preserving the backend. */
export const agentConnection = (
  app: App | undefined,
  existing: boolean
): App => {
  if (app?.kind === "none") {
    throw new Error(
      "Connecting an existing worker requires a web application."
    );
  }
  const { connectAgent: _connection, ...settings } = app ?? { kind: "chat" };
  return existing ? { ...settings, connectAgent: true } : settings;
};

export const applicationForTarget = (
  kind: ApplicationId,
  hosting?: ProjectHosting,
  backend?: Backend
): App => {
  const host = applications[kind];
  const services = host.infrastructure;
  if ("managedBackend" in services) {
    return host.selection.parse({
      kind,
      backend:
        backend ??
        (hosting?.target === "self-hosted"
          ? services.managedBackend.selfHosted
          : undefined),
    });
  }
  return host.selection.parse({ kind });
};

// Only settings the active application cannot edit are parked here. This state
// belongs to the editor and is never part of an installation or recipe.
export const inactiveSettingsSchema = z.strictObject({
  apps: z
    .partialRecord(
      z.enum(applicationIds),
      z.strictObject({ app: fields.app, plugins: fields.plugins })
    )
    .optional(),
  gateway: fields.gateway,
  gatewayModels: z
    .array(
      z.strictObject({
        gateway: registryAddressSchema,
        model: agentConfigurationSchema.shape.model,
        modelIds: z
          .partialRecord(z.enum(applicationIds), applicationModelIds)
          .optional(),
        compactionModel: agentConfigurationSchema.shape.model,
      })
    )
    .optional(),
  managedApp: fields.app,
  selfHostedStorage: fields.storage,
  storage: fields.storage,
  sandbox: fields.sandbox,
  auth: fields.auth,
  restrictAccess: fields.restrictAccess,
  targets: fields.targets,
  tools: fields.tools.optional(),
  workflows: hostingSchema.shape.workflows,
  database: hostingSchema.shape.database,
  eve: z
    .array(
      z.object({ id: eveItemIdSchema, index: z.number().int().nonnegative() })
    )
    .optional(),
  disabled: agentConfigurationSchema.shape.disabledDefaultTools,
});
export type InactiveSettings = z.infer<typeof inactiveSettingsSchema>;

const agentSettings = (
  current: InstallationSelection,
  to: ApplicationId,
  inactive: InactiveSettings
) => {
  const policy = capabilityPolicy(to);
  // Preserve the order of contributed instructions and hooks on a return trip.
  const items = [...new Set(current.eve)];
  for (const { id, index } of inactive.eve ?? []) {
    if (!items.includes(id)) {
      items.splice(index, 0, id);
    }
  }
  const available = items.filter((id) => {
    const { kind } = policy.classify(id);
    return kind === "native" || kind === "local" || kind === "manual";
  });
  const eligible = available.filter(
    (id) =>
      policy.dependencyIssue(id, available, current.channels) === undefined
  );
  // Active items win over restored items. Preserve relative order and leave
  // room for dependencies by restoring only complete, valid selections.
  const active = new Set(current.eve);
  const restored = eligible.filter((id) => !active.has(id));
  const excess = Math.max(0, eligible.length - maxEveItems);
  const deferred = new Set(restored.slice(restored.length - excess));
  const selected = eligible.filter((id) => !deferred.has(id));
  const eve = selected.filter((id) => {
    if (policy.dependencyIssue(id, selected, current.channels) === undefined) {
      return true;
    }
    deferred.add(id);
    return false;
  });
  const hidden = items.flatMap((id, index) =>
    eve.includes(id) ? [] : [{ id, index }]
  );
  const disabled = [
    ...new Set([
      ...(current.agent?.disabledDefaultTools ?? []),
      ...(inactive.disabled ?? []),
    ]),
  ];
  const disabledDefaultTools = disabled.filter((id) =>
    policy.selectable.includes(id)
  );
  return {
    eve,
    agent: current.agent && {
      ...current.agent,
      disabledDefaultTools: disabledDefaultTools.length
        ? disabledDefaultTools
        : undefined,
    },
    inactive: {
      disabled: disabled.filter((id) => !policy.selectable.includes(id)),
      eve: hidden.length ? hidden : undefined,
    },
    deferred: [...deferred],
    excluded: hidden.flatMap(({ id }) =>
      current.eve?.includes(id) === true ? [id] : []
    ),
  };
};

const storageSettings = (
  previous: InstallationSelection["storage"],
  selfHostedStorage: InstallationSelection["storage"],
  project: { app: App; hosting?: ProjectHosting }
) => {
  const plan = resolveInfrastructure({ ...project, storage: previous });
  if (plan.storage === undefined) {
    return {
      storage: undefined,
      inactive: { storage: previous, selfHostedStorage },
    };
  }
  const defaults = defaultProviders(project);
  if (!plan.selfHosted && plan.storage === "fs") {
    return {
      storage: defaults.storage,
      inactive: { storage: undefined, selfHostedStorage: previous },
    };
  }
  // A new explicit provider takes precedence over a suspended private disk.
  const restore = plan.selfHosted && previous === undefined;
  return {
    storage:
      previous ?? (restore ? selfHostedStorage : undefined) ?? defaults.storage,
    inactive: {
      storage: undefined,
      selfHostedStorage: restore ? undefined : selfHostedStorage,
    },
  };
};

const hostingSettings = (
  current: InstallationSelection,
  app: App,
  inactive: InactiveSettings
) => {
  const workflows = current.hosting?.workflows ?? inactive.workflows;
  const database = current.hosting?.database ?? inactive.database;
  const target = current.hosting?.target;
  const services = resolveInfrastructure({ app, hosting: current.hosting });
  const hosting = target && {
    target,
    workflows: services.canChooseWorkflows ? workflows : undefined,
    database:
      services.database ||
      (services.canChooseWorkflows && workflows === "postgres")
        ? database
        : undefined,
  };
  const files = storageSettings(
    current.storage ?? inactive.storage,
    inactive.selfHostedStorage,
    { app, hosting }
  );
  return {
    hosting,
    storage: files.storage,
    inactive: {
      workflows: services.canChooseWorkflows ? undefined : workflows,
      database: hosting?.database ? undefined : database,
      ...files.inactive,
    },
  };
};

const restoredTools = (
  current: InstallationSelection,
  inactive: InactiveSettings,
  eve: string[]
) =>
  // A native capability added while away already supplies the tool.
  current.tools.length
    ? current.tools
    : inactive.tools?.filter(
        (tool) => !eve.includes(tool) && !eve.includes(`@chatjs/${tool}`)
      );

const webSettings = (
  current: InstallationSelection,
  app: App,
  inactive: InactiveSettings,
  eve: string[]
) => {
  const host = applications[app.kind];
  const defaults = defaultProviders({ app, hosting: current.hosting });
  const sandbox = current.sandbox ?? inactive.sandbox;
  const gateway = current.gateway ?? inactive.gateway;
  const auth = current.auth ?? inactive.auth;
  const restrictAccess = current.restrictAccess ?? inactive.restrictAccess;

  const targets = current.targets ?? inactive.targets;
  const desktop = supportsDesktop(host);
  const tools = restoredTools(current, inactive, eve);
  return {
    selection: {
      tools: host.registryTools ? (tools ?? []) : [],
      sandbox: host.infrastructure.sandbox
        ? (sandbox ?? defaults.sandbox)
        : undefined,
      gateway: host.web ? (gateway ?? defaults.gateway) : undefined,
      restrictAccess: host.web ? restrictAccess : undefined,
      auth: host.web ? (auth ?? defaultAuthProviders) : undefined,
      targets: desktop ? targets : undefined,
    },
    inactive: {
      tools: host.registryTools ? undefined : tools,
      sandbox: host.infrastructure.sandbox ? undefined : sandbox,
      targets: desktop ? undefined : targets,
      ...(host.web
        ? { gateway: undefined, auth: undefined, restrictAccess: undefined }
        : { gateway, auth, restrictAccess }),
    },
  };
};

// A forced switch to a local backend should not erase a managed backend choice.
const appForHosting = (
  app: App,
  hosting?: ProjectHosting,
  managedApp?: App
) => {
  if (hosting?.target === "self-hosted") {
    if (resolveInfrastructure({ app }).includedStorage !== undefined) {
      return {
        app: { ...app, ...applicationForTarget(app.kind, hosting) },
        managedApp: app,
      };
    }
  } else if (managedApp?.kind === app.kind) {
    return {
      app:
        app.kind === "board"
          ? agentConnection(managedApp, app.connectAgent === true)
          : managedApp,
      managedApp: undefined,
    };
  }
  return { app, managedApp };
};

export const selectApplication = (
  current: InstallationSelection,
  to: ApplicationId,
  inactive: InactiveSettings = {}
): {
  selection: InstallationSelection;
  inactive: InactiveSettings;
  excluded: string[];
  deferred: string[];
} => {
  const from = current.app?.kind ?? "chat";
  if (from === to) {
    return { selection: current, inactive, excluded: [], deferred: [] };
  }
  const { [to]: previous, ...apps } = inactive.apps ?? {};
  const saved = previous?.app;
  const restored =
    saved?.kind === to ? saved : applicationForTarget(to, current.hosting);
  const { app, managedApp } = appForHosting(
    restored,
    current.hosting,
    inactive.managedApp
  );
  const agent = agentSettings(current, to, inactive);
  const infra = hostingSettings(current, app, inactive);
  const web = webSettings(current, app, inactive, agent.eve);
  return {
    selection: {
      ...current,
      ...web.selection,
      app,
      plugins: previous?.plugins ?? [...defaultPlugins(applications[to])],
      hosting: infra.hosting,
      storage: infra.storage,
      eve: agent.eve.length ? agent.eve : undefined,
      agent: agent.agent,
    },
    inactive: {
      ...inactive,
      managedApp,
      apps: { ...apps, [from]: { app: current.app, plugins: current.plugins } },
      ...agent.inactive,
      ...infra.inactive,
      ...web.inactive,
    },
    excluded: agent.excluded,
    deferred: agent.deferred,
  };
};

const changeInfrastructure = (
  current: InstallationSelection,
  app: App,
  inactive: InactiveSettings
) => {
  const next = hostingSettings(current, app, inactive);
  return {
    selection: {
      ...current,
      app: current.app || app.kind !== "chat" ? app : undefined,
      hosting: next.hosting,
      storage: next.storage,
    },
    inactive: { ...inactive, ...next.inactive },
  };
};

export const selectBackend = (
  current: InstallationSelection,
  backend: NonNullable<Backend>,
  inactive: InactiveSettings = {}
) => {
  const { app } = current;
  if (!app || !("backend" in app)) {
    throw new Error("This starter does not have a selectable backend.");
  }
  return changeInfrastructure(
    current,
    { ...app, backend },
    {
      ...inactive,
      managedApp: undefined,
    }
  );
};

export const selectHostingTarget = (
  current: InstallationSelection,
  target: HostingTarget,
  inactive: InactiveSettings = {}
) => {
  if (current.hosting?.target === target) {
    return { selection: current, inactive };
  }
  const hosting = { ...current.hosting, target };
  const { app, managedApp } = appForHosting(
    current.app ?? { kind: "chat" },
    hosting,
    inactive.managedApp
  );
  // An unconfigured Blob is the Vercel default. If it was already in use
  // on a self-hosted project it was an explicit choice, so remember it.
  const storage = current.storage ?? inactive.storage;
  const defaultBlob =
    storage?.source === createCatalog.storageProvider.defaultValue &&
    Object.keys(storage.options).length === 0;
  const useHostDefault = target === "self-hosted" && defaultBlob;
  const selfHostedStorage =
    current.hosting?.target === "self-hosted" && defaultBlob
      ? storage
      : inactive.selfHostedStorage;
  return changeInfrastructure(
    {
      ...current,
      hosting,
      storage: useHostDefault ? undefined : current.storage,
    },
    app,
    {
      ...inactive,
      storage: useHostDefault ? undefined : inactive.storage,
      managedApp,
      selfHostedStorage,
    }
  );
};

export const selectWorkflows = (
  current: InstallationSelection,
  workflows: NonNullable<ProjectHosting["workflows"]>,
  inactive: InactiveSettings = {}
) =>
  changeInfrastructure(
    {
      ...current,
      hosting: {
        ...current.hosting,
        target: current.hosting?.target ?? "vercel",
        workflows,
      },
    },
    current.app ?? { kind: "chat" },
    inactive
  );

// Switch the active and saved applications together. A later app switch must
// never restore a conversation allowlist belonging to a different gateway.
const switchModelLists = (
  current: InstallationSelection,
  inactive: InactiveSettings,
  next: Partial<Record<ApplicationId, readonly string[]>> = {}
) => {
  const previous: Partial<Record<ApplicationId, readonly string[]>> = {};
  const swap = (app: App | undefined) => {
    if (!app || app.kind === "none" || !applications[app.kind].modelPicker) {
      return app;
    }
    const { modelIds, ...rest } = app;
    if (modelIds && modelIds.length > 0) {
      previous[app.kind] = modelIds;
    }
    const restored = next[app.kind];
    return restored ? { ...rest, modelIds: restored } : rest;
  };
  const apps = structuredClone(inactive.apps);
  for (const saved of Object.values(apps ?? {})) {
    saved.app = swap(saved.app);
  }
  const app = swap(current.app ?? (next.chat ? { kind: "chat" } : undefined));
  return {
    app,
    apps,
    previous: Object.keys(previous).length ? previous : undefined,
  };
};

// Model IDs are local to a gateway, including custom OpenAI-compatible endpoints.
// Only the active gateway's IDs may reach the picker or worker configuration.
export const selectGateway = (
  current: InstallationSelection,
  gateway: string,
  inactive: InactiveSettings = {}
) => {
  const previous = current.gateway ?? defaultProviders(current).gateway;
  if (previous === gateway) {
    return { selection: { ...current, gateway }, inactive, paused: false };
  }
  const { agent } = current;
  const parked = inactive.gatewayModels ?? [];
  const { model, modelIds, compactionModel } =
    parked.find((item) => item.gateway === gateway) ?? {};
  const remaining = parked.filter(
    (item) => item.gateway !== gateway && item.gateway !== previous
  );
  const lists = switchModelLists(current, inactive, modelIds);
  const oldModel = agent?.model;
  const oldCompaction = agent?.compaction;
  const paused =
    lists.previous !== undefined || oldCompaction?.model !== undefined;
  if (previous !== undefined && (paused || oldModel !== undefined)) {
    remaining.push({
      gateway: previous,
      model: oldModel,
      modelIds: lists.previous,
      compactionModel: oldCompaction?.model,
    });
  }
  const threshold = oldCompaction?.threshold;
  return {
    selection: {
      ...current,
      gateway,
      app: lists.app,
      agent: agent && {
        ...agent,
        model,
        compaction:
          threshold === undefined && compactionModel === undefined
            ? undefined
            : { threshold, model: compactionModel },
      },
    },
    inactive: {
      ...inactive,
      apps: lists.apps,
      gatewayModels: remaining.length ? remaining : undefined,
    },
    paused,
  };
};
