import { pluginSelector } from "../../../packages/registry/plugin-integrations";
import { z } from "zod";
import {
  eveCompositionIssue,
  eveItemIdSchema,
} from "../../../packages/registry/eve-catalog";
import type { EveCatalogItem } from "../../../packages/registry/eve-catalog";
import { installationCatalogItem } from "../../../packages/registry/installation-catalog";
import type { InstallationCatalogItem } from "../../../packages/registry/installation-catalog";
import {
  publicRegistryUrlSchema,
  registryItemTemplate,
} from "../../../packages/registry/registry-source";
import type { RegistrySource } from "../../../packages/registry/registry-source";
import { fetchRegistryJson } from "./public-registry-fetch";

const maxItems = 200;
const maxDependencyRequests = 40;
const concurrency = 8;
const itemName = /^[a-z][a-z0-9_-]*(?:\/[a-zA-Z0-9_-]+)*$/u;
const entrySchema = z.object({
  name: z.string().max(160).regex(itemName),
  type: z.string().optional(),
  title: z.string().max(200).optional(),
  description: z.string().max(2000).optional(),
  registryDependencies: z.array(z.string().max(2000)).max(80).optional(),
  envVars: z.record(z.string(), z.unknown()).optional(),
  meta: z
    .looseObject({
      chatjs: z.unknown().optional(),
      eve: z
        .object({
          hidden: z.boolean().optional(),
          category: z
            .string()
            .regex(/^[a-z][a-z0-9_-]*$/u)
            .optional(),
          docs: z.string().optional(),
          requires: z.string().optional(),
          requiresChatJS: z.boolean().optional(),
          setup: z.unknown().optional(),
        })
        .optional(),
    })
    .optional(),
});
type Entry = z.infer<typeof entrySchema>;
const registryNameSchema = z.string().trim().min(1).max(120);
const indexSchema = z.object({
  name: registryNameSchema.optional(),
  title: z.unknown().optional(),
  items: z.array(z.unknown()).max(maxItems),
});

const registryDisplayName = (name: string): string =>
  /^[a-z0-9]+(?:[-_][a-z0-9]+)*$/u.test(name)
    ? name
        .split(/[-_]/u)
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ")
    : name;

export interface ExternalRegistryCatalog {
  title: string;
  eve: EveCatalogItem[];
  chatjs: InstallationCatalogItem[];
  listed: string[];
  skipped: number;
}

export const registryDiscoveryErrors = {
  empty: "This registry index is empty. Try another catalog URL.",
  unsupported:
    "No supported capabilities found. Enter a public EVE or shadcn registry index with ChatJS tools, plugins, gateways or sandboxes.",
  unavailable:
    "The registry could not be loaded. Check the public URL or try again.",
} as const;

const nativeEntry = (item: Entry): boolean =>
  item.meta?.eve !== undefined ||
  (item.name.includes("/") &&
    (item.type === undefined || item.type === "registry:item"));

const itemUrl = (source: RegistrySource, name: string) =>
  registryItemTemplate(source).replace("{name}", name);

const docsUrl = (source: RegistrySource, docs: string | undefined) => {
  const url = docs === undefined ? null : URL.parse(docs, source.url);
  return url !== null && publicRegistryUrlSchema.safeParse(url.href).success
    ? url.href
    : source.url;
};

const nativeCapability = (
  source: RegistrySource,
  title: string,
  item: Entry
) => {
  const meta = item.meta?.eve;
  const id = eveItemIdSchema.safeParse(
    source.namespace === undefined
      ? itemUrl(source, item.name)
      : `${source.namespace}/${item.name}`
  );
  if (
    !id.success ||
    meta?.hidden === true ||
    eveCompositionIssue(item.name) !== undefined
  ) {
    return [];
  }
  const [category, ...name] = item.name.split("/");
  return [
    {
      id: id.data,
      title: item.title ?? (name.length > 0 ? name.join("/") : item.name),
      description: item.description ?? "",
      category: meta?.category ?? (name.length > 0 ? category : "tool"),
      source: title,
      requiresChatJS: meta?.requiresChatJS,
      requires: meta?.requires,
      setup: meta?.setup !== undefined,
      environment: Object.keys(item.envVars ?? {}),
      docs: docsUrl(source, meta?.docs),
    },
  ];
};

const chatjsItem = (
  source: RegistrySource,
  title: string,
  address: string,
  item: Entry
) => {
  const catalog = installationCatalogItem(item);
  const external = (item.registryDependencies ?? []).flatMap((dependency) => {
    const url = publicRegistryUrlSchema.safeParse(dependency);
    return url.success ? [url.data] : [];
  });
  return {
    ...catalog,
    address,
    source: title,
    docs: source.url,
    dependencies: [...catalog.dependencies, ...external],
  };
};

const parseEntry = (value: unknown) => {
  const parsed = entrySchema.safeParse(value);
  return parsed.success ? [parsed.data] : [];
};

const canSelect = (item: InstallationCatalogItem) =>
  item.definition !== undefined;

type ItemQueue = Map<string, Entry | undefined>;
type FetchJson = typeof fetchRegistryJson;

const fetchItemMetadata = async (
  address: string,
  summary: Entry | undefined,
  signal: AbortSignal,
  fetchJson: FetchJson
) => {
  try {
    const [item] = parseEntry(await fetchJson(address, signal));
    return item !== undefined &&
      (summary === undefined || item.name === summary.name)
      ? { item: { ...summary, ...item } }
      : { invalid: true };
  } catch {
    return { unavailable: true };
  }
};

const queueDependencies = (
  metadata: InstallationCatalogItem,
  visited: Set<string>,
  queued: ItemQueue
) => {
  for (const dependency of metadata.dependencies) {
    if (
      dependency.startsWith("https://") &&
      !visited.has(dependency) &&
      !queued.has(dependency)
    ) {
      queued.set(dependency, undefined);
    }
  }
};

const collectMetadata = async (
  source: RegistrySource,
  title: string,
  queued: ItemQueue,
  eve: Map<string, EveCatalogItem>,
  signal: AbortSignal,
  fetchJson: FetchJson
) => {
  const chatjs = new Map<string, InstallationCatalogItem>();
  const visited = new Set<string>();
  let skipped = 0;
  let unavailable = 0;
  // Fetch metadata for sparse ChatJS indexes and their HTTPS dependencies.
  // Native EVE discovery uses the index already published by EVE registries.
  const budget = maxItems + maxDependencyRequests;
  while (queued.size > 0 && visited.size < budget && !signal.aborted) {
    const batch = [...queued].slice(
      0,
      Math.min(concurrency, budget - visited.size)
    );
    for (const [address] of batch) {
      queued.delete(address);
      visited.add(address);
    }
    // eslint-disable-next-line no-await-in-loop -- Keep remote metadata requests bounded.
    const results = await Promise.all(
      batch.map(
        async ([address, summary]) =>
          await fetchItemMetadata(address, summary, signal, fetchJson)
      )
    );
    for (const [index, [address, summary]] of batch.entries()) {
      const result = results[index];
      if (result.item === undefined) {
        skipped += 1;
        unavailable += result.unavailable === true ? 1 : 0;
        continue;
      }
      const { item } = result;
      if (
        item.meta?.chatjs === undefined &&
        nativeEntry(item) &&
        summary !== undefined
      ) {
        for (const capability of nativeCapability(source, title, item)) {
          eve.set(capability.id, capability);
        }
        continue;
      }
      try {
        // The index lists the concrete descriptors Create can display per app.
        if (pluginSelector(item.meta?.chatjs)) {
          continue;
        }
        const metadata = chatjsItem(source, title, address, item);
        // Storage providers are selected from the Files SDK catalog, even for mixed indexes.
        if (metadata.definition?.kind === "storage") {
          continue;
        }
        chatjs.set(address, metadata);
        queueDependencies(metadata, visited, queued);
      } catch {
        skipped += 1;
      }
    }
  }

  return { chatjs, skipped: skipped + queued.size, unavailable };
};

const indexItems = (
  source: RegistrySource,
  title: string,
  entries: Entry[]
) => {
  const eve = new Map<string, EveCatalogItem>();
  const queued: ItemQueue = new Map();
  for (const entry of entries) {
    if (entry.meta?.eve?.hidden === true) {
      continue;
    }
    if (entry.meta?.chatjs === undefined && nativeEntry(entry)) {
      for (const item of nativeCapability(source, title, entry)) {
        eve.set(item.id, item);
      }
    } else if (
      entry.type === undefined ||
      entry.type === "registry:item" ||
      entry.meta?.chatjs !== undefined
    ) {
      queued.set(itemUrl(source, entry.name), entry);
    }
  }
  return { eve, queued };
};

export const discoverRegistry = async (
  source: RegistrySource,
  fetchJson = fetchRegistryJson
): Promise<
  | { catalog: ExternalRegistryCatalog }
  | { error: keyof typeof registryDiscoveryErrors }
> => {
  const signal = AbortSignal.timeout(12_000);
  let response: unknown;
  try {
    response = await fetchJson(source.url, signal);
  } catch (error) {
    return {
      error: error instanceof SyntaxError ? "unsupported" : "unavailable",
    };
  }
  const index = indexSchema.safeParse(response);
  if (!index.success) {
    return { error: "unsupported" };
  }
  if (index.data.items.length === 0) {
    return { error: "empty" };
  }

  const { name } = index.data;
  const displayTitle = registryNameSchema.safeParse(index.data.title);
  const fallbackTitle =
    name === undefined
      ? new URL(source.url).hostname
      : registryDisplayName(name);
  const title = displayTitle.success ? displayTitle.data : fallbackTitle;
  const entries = [
    ...new Map(
      index.data.items.flatMap(parseEntry).map((item) => [item.name, item])
    ).values(),
  ];
  const { eve, queued } = indexItems(source, title, entries);
  const { chatjs, skipped, unavailable } = await collectMetadata(
    source,
    title,
    queued,
    eve,
    signal,
    fetchJson
  );
  if (eve.size === 0 && ![...chatjs.values()].some(canSelect)) {
    return { error: unavailable > 0 ? "unavailable" : "unsupported" };
  }
  return {
    catalog: {
      title,
      eve: [...eve.values()],
      chatjs: [...chatjs.values()],
      listed: entries.map((entry) => itemUrl(source, entry.name)),
      skipped,
    },
  };
};
