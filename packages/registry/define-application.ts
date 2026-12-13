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

interface Application extends ApplicationPolicy {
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
