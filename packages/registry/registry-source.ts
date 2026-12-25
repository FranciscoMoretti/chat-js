import { z } from "zod";

// Preserve the published name for display. Item IDs are validated separately.
export const registryNameSchema = z.string().trim().min(1).max(120);

export const publicRegistryUrlSchema = z
  .string()
  .trim()
  .max(2000)
  .transform((value, context) => {
    try {
      const url = new URL(value);
      if (
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        !url.hash &&
        !url.port
      ) {
        return url.href;
      }
    } catch {
      // Report the same validation error for malformed and unsupported URLs.
    }
    context.addIssue({
      code: "custom",
      message: "Enter a public HTTPS URL without credentials or a fragment.",
    });
    return z.NEVER;
  });

const templateMarker = "chatjs-registry-item-name";
const itemTemplateSchema = z
  .string()
  .trim()
  .refine((value) => {
    const path = URL.parse(value)?.pathname;
    return (
      path?.includes("%7Bname%7D") === true &&
      value.split("{name}").length === 2 &&
      publicRegistryUrlSchema.safeParse(value.replace("{name}", templateMarker))
        .success
    );
  }, "Enter a public HTTPS item URL template with {name} in its path.");

export const registrySourceSchema = z.strictObject({
  url: publicRegistryUrlSchema.refine(
    (value) => !/%7Bname%7D|\{name\}/iu.test(value),
    "Enter the registry index URL. Use the template field for {name}."
  ),
  namespace: z
    .string()
    .trim()
    .regex(
      /^@(?!skills$|chatjs$)[a-z][a-z0-9-]{0,39}$/u,
      "Use a namespace such as @acme."
    )
    .optional(),
  itemTemplate: itemTemplateSchema.optional(),
});
export type RegistrySource = z.infer<typeof registrySourceSchema>;

const selectionSourceSchema = registrySourceSchema.extend({
  selected: z.array(z.string().min(1).max(2000)).max(200).optional(),
});
export const registrySourcesSchema = z
  .array(selectionSourceSchema)
  .max(8)
  .refine(
    (sources) =>
      new Set(sources.map((source) => source.url)).size === sources.length,
    "Add each registry index only once."
  )
  .refine((sources) => {
    const namespaces = sources.flatMap(({ namespace }) =>
      namespace === undefined ? [] : [namespace]
    );
    return new Set(namespaces).size === namespaces.length;
  }, "Use each EVE namespace for only one registry.");

export const registryItemTemplate = (source: RegistrySource): string =>
  source.itemTemplate ??
  new URL("{name}.json", source.url).href.replace("%7Bname%7D", "{name}");

export const requireSecure = (url: string, redirect = false): void => {
  const parsed = new URL(url);
  if (parsed.protocol === "https:") {
    return;
  }
  if (
    !redirect &&
    parsed.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)
  ) {
    return;
  }
  throw new Error(
    "Registry requests must use HTTPS (HTTP is allowed only on loopback, without redirects)."
  );
};
