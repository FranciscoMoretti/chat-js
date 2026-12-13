import { PROVIDER_NAMES, getProvider } from "files-sdk/providers";

const unsupported = ["box", "bun-s3", "convex", "s3-fetch"] as const;
export type SupportedStorageId = Exclude<
  (typeof PROVIDER_NAMES)[number],
  (typeof unsupported)[number]
>;
const unavailable: ReadonlySet<string> = new Set(unsupported);

/** Shared provider metadata without the registry builder's filesystem dependencies. */
export const builtInStorageProviders = PROVIDER_NAMES.filter(
  (id): id is SupportedStorageId => !unavailable.has(id)
).map((id) => {
  const provider = getProvider(id);
  if (!provider) {
    throw new Error(`Missing Files SDK provider: ${id}`);
  }
  if (id === "fs") {
    return {
      ...provider,
      slug: id,
      name: "Private disk",
      description:
        "Mount a persistent volume on a single server. Set CHATJS_FILES_DIR to its private directory.",
      env: { ...provider.env, config: [] },
    };
  }
  return { ...provider, slug: id };
});
