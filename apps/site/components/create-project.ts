import { agentModelId } from "../../../packages/registry/agent-configuration";
import {
  applications,
  approvalIssue,
} from "../../../packages/registry/applications";
import type { ApplicationId } from "../../../packages/registry/applications";
import type { InstallationSelection } from "../../../packages/registry/installation";
import type { PreviewCatalogItem } from "./create-preview/preview-catalog";

export interface Scene {
  name: string;
  title: string;
  shortTitle?: string;
  plugin?: string;
}

export interface PreviewDefinition {
  scenes: readonly [Scene, ...Scene[]];
  guestPlugin?: string;
  desktopFrame?: boolean;
  example?: (item: PreviewCatalogItem) => string | undefined;
}

export const applicationSwitchIssue = (
  from: ApplicationId,
  to: ApplicationId,
  model: string,
  draft: InstallationSelection | null
) =>
  model && !agentModelId.safeParse(model).success
    ? `Enter a valid ${applications[from].label} model ID before switching apps.`
    : approvalIssue(to, draft?.agent);
