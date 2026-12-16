import { z } from "zod";

interface CapabilityInfo {
  id: string;
  title: string;
  description: string;
  /** This app supplies its own implementation of a public EVE item. */
  registryItem?: boolean;
  requires?: string;
}
export interface ApplicationPolicy {
  optional: readonly CapabilityInfo[];
  required: readonly CapabilityInfo[];
  unavailable: Readonly<Record<string, string>>;
  registries?: readonly string[];
}

export interface PluginHost {
  host: string;
  capabilities?: readonly string[];
  defaults?: readonly string[];
}

export interface Application extends ApplicationPolicy {
  plugins?: PluginHost;
  packages?: readonly string[];
  dependencies?: readonly string[];
  installer?: "custom";
  reports?: "account" | "thread";
  label: string;
  infrastructure: {
    database: boolean;
    files: boolean;
    sandbox: boolean;
    selectableWorkflows?: boolean;
    managedBackend?: {
      name: string;
      selfHosted: string;
      targetIssue: string;
      storageIssue: string;
    };
  };
  modelPicker: boolean;
  desktop: boolean;
  web: boolean;
  setup: readonly string[];
  template: string;
  workerRoot: string;
  chatSdk: string;
  interactiveApproval: boolean;
  requiresBun: boolean;
  selection: z.ZodObject;
}

// Use the registry's schema builder even when a starter has its own Zod version.
export const defineApplication = <const T extends Application>(
  define: (schema: typeof z) => T
): T => define(z);

/** A Next starter with its own native EVE agent and Postgres schema. */
export const defineWebApplication = <
  const Id extends string,
  const Options extends Pick<Application, "label"> &
    Partial<
      Pick<
        Application,
        | "plugins"
        | "reports"
        | "modelPicker"
        | "desktop"
        | "setup"
        | "packages"
        | "chatSdk"
        | "interactiveApproval"
        | "requiresBun"
        | "required"
        | "unavailable"
      >
    >,
>(
  id: Id,
  options: Options
) =>
  defineApplication((schema) => ({
    ...options,
    modelPicker: options.modelPicker ?? false,
    desktop: options.desktop ?? false,
    setup: options.setup ?? [],
    chatSdk: options.chatSdk ?? "4.44.0",
    interactiveApproval: options.interactiveApproval ?? true,
    requiresBun: options.requiresBun ?? false,
    required: options.required ?? [],
    unavailable: options.unavailable ?? {},
    selection: schema.strictObject({ kind: schema.literal(id) }),
    dependencies: ["database"],
    infrastructure: { database: true, files: true, sandbox: true },
    web: true,
    template: `${id}-app`,
    workerRoot: ".",
    optional: [],
  }));
