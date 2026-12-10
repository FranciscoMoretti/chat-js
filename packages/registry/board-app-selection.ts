import { z } from "zod";
/** Default EVE tools that the Factory worker lets a project turn off. */
export const boardSelectableDefaultTools: readonly string[] = [
  "tool/read_file",
  "tool/write_file",
  "tool/web_fetch",
  "tool/web_search",
];

export const boardBackends = ["managed", "postgres"] as const;
export const boardHostingOptions = ["vercel", "self-hosted"] as const;
export type BoardHosting = (typeof boardHostingOptions)[number];

export const boardAppSelectionSchema = z
  .strictObject({
    kind: z.literal("board"),
    backend: z.enum(boardBackends).default("managed"),
    hosting: z.enum(boardHostingOptions).optional(),
  })
  .refine(
    ({ hosting, backend }) =>
      hosting !== "self-hosted" || backend === "postgres",
    {
      path: ["backend"],
      message: "Select Postgres for self-hosted Factory.",
    }
  );

export const appSelectionSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("chat") }),
  boardAppSelectionSchema,
  z.strictObject({ kind: z.literal("none") }),
]);

export type BoardAppSelection = z.infer<typeof boardAppSelectionSchema>;
