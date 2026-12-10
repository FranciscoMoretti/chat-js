import { z } from "zod";
import { applyDefaults, configDescriptionSchema } from "./lib/config-schema";

/** Configuration contributed by the Chat starter to the project generator. */
export const starterChatDefaults = (
  input: Pick<
    Parameters<typeof applyDefaults>[0],
    "appName" | "appPrefix" | "appUrl" | "authentication"
  >
) => {
  const { ai: _ai, ...app } = applyDefaults(input);
  return app;
};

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
  visit(configDescriptionSchema, "");
  return result;
};
