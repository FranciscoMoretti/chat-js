import { z } from "zod";
import { eveCatalogItemsSchema } from "../../../../packages/registry/eve-catalog";
import type { InstallationCatalogItem } from "../../../../packages/registry/installation-catalog";
import type { InstallationSelection } from "../../../../packages/registry/installation";
import { publicRegistryUrlSchema } from "../../../../packages/registry/registry-source";
import type { RegistrySource } from "../../../../packages/registry/registry-source";
import type { ExternalRegistryCatalog } from "../../lib/external-registry";

export type RegistrySourcesResult = Record<
  string,
  { catalog: ExternalRegistryCatalog } | { error: string }
>;

const registryAccents = ["teal", "amber", "violet", "indigo", "rose"] as const;

export const registryAccent = (url: string) => {
  let hash = 0;
  for (const character of url) {
    hash = Math.imul(hash, 31) + (character.codePointAt(0) ?? 0);
  }
  return registryAccents[Math.abs(hash) % registryAccents.length];
};

export const registryDiscoveryUrl = ({
  url,
  namespace,
  itemTemplate,
}: RegistrySource): string => {
  const query = new URLSearchParams({ url });
  if (namespace !== undefined) {
    query.set("namespace", namespace);
  }
  if (itemTemplate !== undefined) {
    query.set("itemTemplate", itemTemplate);
  }
  return `/api/external-registry?${query}`;
};

export const unavailableRegistryItems = (
  installation: InstallationSelection,
  available: readonly InstallationCatalogItem[],
  registryUrls: ReadonlyMap<string, string>
) =>
  (["tools", "plugins"] as const).flatMap((key) =>
    installation[key].flatMap((address) => {
      const parsed = publicRegistryUrlSchema.safeParse(address);
      const kind = key === "tools" ? "tool" : "plugin";
      if (
        !parsed.success ||
        available.some(
          (item) => item.address === address && item.definition?.kind === kind
        )
      ) {
        return [];
      }
      const url = new URL(parsed.data);
      const registryUrl = registryUrls.get(address) ?? parsed.data;
      return [
        {
          address,
          key,
          kind,
          registryUrl,
          title:
            url.pathname.split("/").findLast((segment) => segment.length > 0) ??
            url.hostname,
          source: new URL(registryUrl).hostname,
        },
      ];
    })
  );

const itemShape = z.object({
  name: z.string(),
  address: z.string(),
  title: z.string(),
  description: z.string(),
  dependencies: z.array(z.string()),
});
const catalogSchema = z.object({
  title: z.string(),
  eve: eveCatalogItemsSchema,
  chatjs: z.array(
    z.custom<InstallationCatalogItem>(
      (item) => itemShape.safeParse(item).success
    )
  ),
  listed: z.array(z.string()),
  skipped: z.number(),
});

export const fetchRegistryCatalog = async (
  url: string
): Promise<ExternalRegistryCatalog> => {
  const response = await fetch(url);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error("Could not load the registry.");
  }
  if (!response.ok) {
    const parsed = z.object({ error: z.string() }).safeParse(body);
    throw new Error(
      parsed.success ? parsed.data.error : "Could not load the registry."
    );
  }
  return catalogSchema.parse(body);
};

export const loadRegistrySources = async ([, urls]: readonly [
  string,
  readonly string[],
]): Promise<RegistrySourcesResult> =>
  Object.fromEntries<RegistrySourcesResult[string]>(
    await Promise.all(
      urls.map(async (url) => {
        try {
          return [url, { catalog: await fetchRegistryCatalog(url) }] as const;
        } catch (error) {
          return [
            url,
            {
              error:
                error instanceof Error
                  ? error.message
                  : "Could not load the registry.",
            },
          ] as const;
        }
      })
    )
  );
