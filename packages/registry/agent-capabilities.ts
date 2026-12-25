import type { ApplicationPolicy } from "./define-application";
import { eveDefaultToolIds } from "./agent-configuration";
import modules from "../agent/presets/capabilities.json" with { type: "json" };
import type { ApplicationId } from "./applications";
import { applications } from "./applications";
import { eveCompositionIssue, eveItemIdSchema } from "./eve-catalog";
import { projectChannelIds } from "./project-channels";

interface Selection {
  readonly agent?: {
    readonly defaultTools: boolean;
    readonly disabledDefaultTools?: readonly string[];
  };
  readonly eve?: readonly string[];
  readonly channels?: readonly string[];
}

// Titles for the offline picker. EVE installs every explicit tool selection.
export const presetChoices = [...modules.tools, ...modules.items];
export const presetFiles = modules.items;
export const capabilityPolicy = (app: ApplicationId) => {
  const descriptor = applications[app];
  const { optional, unavailable, registries }: ApplicationPolicy = descriptor;
  const required: readonly string[] = descriptor.required.map(
    (item) => item.id
  );
  const selectable: readonly string[] = eveDefaultToolIds.filter(
    (id) => !Object.hasOwn(unavailable, id) && !required.includes(id)
  );
  const classify = (id: string) => {
    if (projectChannelIds.some((channel) => id === `channel/${channel}`)) {
      return { kind: "channel" } as const;
    }
    if (required.includes(id)) {
      return {
        kind: "required",
        issue: `Included by ${descriptor.label}.`,
      } as const;
    }
    if (Object.hasOwn(unavailable, id)) {
      return { kind: "unavailable", issue: unavailable[id] } as const;
    }
    if (
      optional.some((item) => item.id === id) ||
      presetFiles.some((item) => item.id === id)
    ) {
      return { kind: "local" } as const;
    }
    if (
      Object.values(applications).some((application: ApplicationPolicy) =>
        application.optional.some(
          (item) => item.id === id && item.registryItem !== true
        )
      )
    ) {
      return {
        kind: "unavailable",
        issue: `This integration is unavailable in ${descriptor.label}.`,
      } as const;
    }
    if (
      registries &&
      (id.startsWith("https://") ||
        (id.startsWith("@") &&
          !registries.some((namespace) => id.startsWith(`${namespace}/`))))
    ) {
      return {
        kind: "unavailable",
        issue: `${descriptor.label} accepts EVE, ${registries.join(" and ")} items.`,
      } as const;
    }
    const issue = eveCompositionIssue(id);
    if (issue !== undefined) {
      return { kind: "manual", issue } as const;
    }
    if (!eveItemIdSchema.safeParse(id).success) {
      return { kind: "unavailable", issue: "Invalid EVE item." } as const;
    }
    return { kind: "native" } as const;
  };
  const dependencyIssue = (
    id: string,
    enabled: readonly string[],
    channels: readonly string[] = []
  ) => {
    const selected = (item: string) =>
      enabled.includes(item) ||
      channels.some((channel) => item === `channel/${channel}`);
    const conflict = optional.find(
      (item) =>
        item.conflictsWith !== undefined &&
        ((item.id === id && selected(item.conflictsWith.id)) ||
          (item.conflictsWith.id === id && selected(item.id)))
    );
    if (conflict?.conflictsWith) {
      return conflict.conflictsWith.message;
    }
    const seen = new Set<string>();
    let issue: string | undefined;
    let item = optional.find((candidate) => candidate.id === id);
    while (item?.requires !== undefined) {
      if (seen.has(item.id)) {
        issue = `Circular dependency in ${item.title}.`;
        break;
      }
      seen.add(item.id);
      const dependency: string = item.requires;
      const next = optional.find((candidate) => candidate.id === dependency);
      if (!selected(dependency)) {
        issue = `${item.title} requires ${next?.title ?? dependency}.`;
        break;
      }
      item = next;
    }
    return issue;
  };
  return { selectable, required, classify, dependencyIssue };
};
export const agentCapability = (app: ApplicationId, id: string) =>
  capabilityPolicy(app).classify(id);

export const resolveAgentCapabilities = (
  app: ApplicationId,
  { agent, eve = [], channels = [] }: Selection
) => {
  const policy = capabilityPolicy(app);
  const defaults = policy.selectable;
  const selected = new Set<string>(
    agent?.defaultTools === false
      ? []
      : defaults.filter(
          (id) => agent?.disabledDefaultTools?.includes(id) !== true
        )
  );
  const policyItems: ApplicationPolicy = applications[app];
  const overrides = new Set(
    policyItems.optional.flatMap((item) =>
      item.override && eve.includes(item.id) ? [item.override.id] : []
    )
  );
  const native: string[] = [];
  const excluded: { id: string; issue: string; index: number }[] = [];
  for (const [index, id] of eve.entries()) {
    const capability = policy.classify(id);
    const { kind } = capability;
    const issue = capability.issue ?? policy.dependencyIssue(id, eve, channels);
    if (issue !== undefined) {
      excluded.push({ id, issue, index });
    } else if (kind !== "channel") {
      selected.add(id);
      if (kind === "native" && !overrides.has(id)) {
        native.push(id);
      }
    }
  }
  return {
    selected: [...selected],
    required: policy.required,
    native,
    excluded,
  };
};
