import { pluginSlots } from "../../../registry/plugin-contributions";
import { pluginRoutes } from "../../../registry/plugin-entry";
import {
  pluginDefinitionSchema,
  toolDefinitionSchema,
} from "../../../registry/metadata";
import type { ToolDefinition } from "../../../registry/metadata";

const nextEntry =
  /^(?:src\/)?app\/(?:.*\/)?(?<entry>page|layout|route|loading|error|not-found|template|default|global-error)\.[jt]sx?$/u;
// EVE discovers entry points relative to the starter’s worker directory.
const eveEntries = [
  /^agent\/(?:subagents\/[^/]+\/)*(?<entry>hooks|tools|channels|instrumentation|connections|extensions)\/.+\.[cm]?[jt]s$/u,
  /^agent\/(?:subagents\/[^/]+\/)*(?<entry>agent|sandbox)\.[cm]?[jt]s$/u,
  /^agent\/(?:subagents\/[^/]+\/)*(?<entry>instructions|system)(?:\/[^/]+)?\.(?:md|[cm]?[jt]s)$/u,
];
const fixtureSource = /\.(?:test|spec|visual)\.[cm]?[jt]sx?$/u;

const enabledNames = (
  entries: readonly (readonly [string, unknown])[]
): string[] =>
  entries.filter(([, enabled]) => Boolean(enabled)).map(([name]) => name);

const toolIntegrations = (value: ToolDefinition): string[] =>
  enabledNames([
    ["tools/execution", true],
    ["tools/catalog", true],
    ["tools/ui", value.tools.some((item) => item.rendererExport !== undefined)],
    [
      "tools/definitions",
      value.tools.some((item) => item.definitionExport !== undefined),
    ],
    ["tools/composer", value.tools.some((item) => item.composer !== undefined)],
    [
      "tools/selection",
      value.tools.some(
        (item) =>
          item.composer !== undefined || item.definitionExport !== undefined
      ),
    ],
    ["tools/configuration", value.config],
  ]);

export const nativeEntries = (paths: readonly string[]) => {
  const nativeEntryPoints: { path: string; convention: string }[] = [];
  const frameworkFiles: string[] = [];
  for (const file of [...new Set(paths)].toSorted()) {
    if (fixtureSource.test(file)) {
      continue;
    }
    const next = nextEntry.exec(file);
    const eve = eveEntries
      .map((pattern) => pattern.exec(file))
      .find((match) => match !== null);
    if (next) {
      nativeEntryPoints.push({
        path: file,
        convention: `Next.js ${next.groups?.entry}`,
      });
    } else if (eve) {
      nativeEntryPoints.push({
        path: file,
        convention: `EVE ${eve.groups?.entry}`,
      });
    } else if (
      file.startsWith("app/") ||
      file.startsWith("agent/") ||
      file.startsWith("src/app/")
    ) {
      frameworkFiles.push(file);
    }
  }
  return { nativeEntryPoints, frameworkFiles };
};

/** Inventory descriptor wiring and known native path conventions; never execute source. */
export const installationActivation = (
  metadata: unknown,
  paths: readonly string[]
) => {
  const plugin = pluginDefinitionSchema.safeParse(metadata);
  const tool = toolDefinitionSchema.safeParse(metadata);
  const integrations = new Set(tool.success ? toolIntegrations(tool.data) : []);
  const registrations = new Set<string>();
  if (plugin.success) {
    const definition = plugin.data;
    for (const { registration, integration } of pluginRoutes(definition)) {
      registrations.add(registration);
      if (integration !== undefined) {
        integrations.add(integration);
      }
    }
    if ((definition.databaseSchemas?.length ?? 0) > 0) {
      integrations.add("database");
      registrations.add("installed-database");
    }
  }
  return {
    slots: plugin.success ? pluginSlots(plugin.data) : [],
    integrations: [...integrations]
      .toSorted()
      .map((name) => `integrations/${name}.ts`),
    registrations: [...registrations]
      .toSorted()
      .map((name) => `chatjs/generated/${name}.ts`),
    ...nativeEntries(paths),
    note: "Native entries match framework path conventions; exports and framework configuration determine activation. Other framework files are source, not confirmed entry points. Database schemas do not apply migrations.",
  };
};

export const formatActivation = (
  inventory: ReturnType<typeof installationActivation>
): string =>
  [
    ...inventory.slots.map(
      ({ slot, composition, exclusive }) =>
        `  ${composition} ${slot}${exclusive === undefined ? "" : ` (${exclusive}, exclusive)`}`
    ),
    ...inventory.integrations.map(
      (file) => `  App-owned composition (preserved): ${file}`
    ),
    ...inventory.registrations.map(
      (file) => `  Generated registration: ${file}`
    ),
    ...inventory.nativeEntryPoints.map(
      (entry) => `  Native convention (${entry.convention}): ${entry.path}`
    ),
    ...inventory.frameworkFiles.map(
      (file) => `  Framework source (activation not inferred): ${file}`
    ),
  ].join("\n");
