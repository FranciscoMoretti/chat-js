import { z } from "zod";
import { agentModelId } from "./agent-configuration";

export const applicationModelIds = z
  .array(z.string().trim().max(200))
  .transform((models) => [...new Set(models.filter(Boolean))])
  .pipe(z.array(agentModelId).max(30))
  .readonly();

interface CapabilityInfo {
  id: string;
  title: string;
  description: string;
  /** This app supplies its own implementation of a public EVE item. */
  registryItem?: boolean;
  /** This capability must adapt a selected EVE item at its discovery path. */
  override?: { id: string; file: string; reason: string };
  plugins?: readonly string[];
  requires?: string;
  conflictsWith?: { id: string; message: string };
}
export interface ApplicationPolicy {
  optional: readonly CapabilityInfo[];
  required: readonly CapabilityInfo[];
  unavailable: Readonly<Record<string, string>>;
  registries?: readonly string[];
}

export interface ApplicationPlugins {
  capabilities?: readonly string[];
  defaults?: readonly string[];
}

export interface SetupRequirement {
  title?: string;
  note?: string;
  variables?: readonly string[];
}

export interface Application extends ApplicationPolicy {
  plugins?: ApplicationPlugins;
  packages?: readonly string[];
  installer?: "custom";
  label: string;
  infrastructure: {
    database: boolean;
    files: boolean;
    sandbox: boolean;
    selectableWorkflows?: boolean;
    managedBackend?: {
      name: string;
      storageLabel: string;
      choices: Readonly<
        Record<
          string,
          {
            label: string;
            caption: string;
            description: string;
            databaseNote?: string;
          }
        >
      >;
      selfHosted: string;
      targetIssue: string;
      storageIssue: string;
    };
  };
  guidance?: {
    connectionNote?: string;
    memoryNote?: string;
    channelNote?: string;
    storageNote?: (source: string) => string | undefined;
    account?: SetupRequirement;
    deployment?: (selfHosted: boolean) => readonly SetupRequirement[];
  };
  registryTools: boolean;
  modelPicker: boolean;
  web: boolean;
  setup: readonly string[];
  template: string;
  interactiveApproval: boolean;
  selection: z.ZodObject<{ kind: z.ZodLiteral<string> }>;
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
        | "guidance"
        | "plugins"
        | "registryTools"
        | "modelPicker"
        | "setup"
        | "packages"
        | "interactiveApproval"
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
    registryTools: options.registryTools ?? false,
    modelPicker: options.modelPicker ?? false,
    setup: options.setup ?? [],
    interactiveApproval: options.interactiveApproval ?? true,
    required: options.required ?? [],
    unavailable: options.unavailable ?? {},
    selection: schema.strictObject({
      kind: schema.literal(id),
      modelIds: (options.modelPicker === true
        ? applicationModelIds
        : schema.never()
      ).optional(),
    }),
    infrastructure: { database: true, files: true, sandbox: true },
    web: true,
    template: `${id}-app`,
    optional: [],
  }));
