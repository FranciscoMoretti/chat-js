import { z } from "zod";
import { webConfigSchema, webDescriptionSchema } from "./next/lib/web-config";

/** Configuration contributed by the Chat starter to the project generator. */
export const starterChatDefaults = (
  input: Pick<
    z.input<typeof webConfigSchema>,
    "appName" | "appPrefix" | "appUrl" | "authentication"
  >
) => webConfigSchema.parse(input);

export const describeChatConfig = (): ReadonlyMap<string, string> => {
  const result = new Map<string, string>();
  const visit = (node: unknown, prefix: string): void => {
    if (!(node instanceof z.ZodType)) {
      return;
    }
    if (
      typeof node.description === "string" &&
      node.description !== "" &&
      prefix !== ""
    ) {
      result.set(prefix, node.description);
    }

    if (node instanceof z.ZodObject) {
      for (const [key, property] of Object.entries(node.shape)) {
        visit(property, prefix ? `${prefix}.${key}` : key);
      }
    }
    if (node instanceof z.ZodDiscriminatedUnion) {
      for (const option of node.options.values()) {
        visit(option, prefix);
      }
    }
  };
  visit(webDescriptionSchema, "");
  return result;
};
