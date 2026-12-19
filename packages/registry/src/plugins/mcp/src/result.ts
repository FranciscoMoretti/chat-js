import { z } from "zod";

const modelOutput = z.discriminatedUnion("type", [
  z.object({ type: z.literal("json"), value: z.json() }),
  z.object({ type: z.literal("text"), value: z.string() }),
  z.object({
    type: z.literal("content"),
    value: z.array(
      z.discriminatedUnion("type", [
        z.object({ type: z.literal("text"), text: z.string() }),
        z.object({
          type: z.literal("file"),
          mediaType: z.string(),
          filename: z.string().optional(),
          data: z.object({ type: z.literal("data"), data: z.string() }),
        }),
      ])
    ),
  }),
]);
export const eveMcpResult = z.object({
  kind: z.literal("chatjs.mcp-result"),
  output: z.json(),
  modelOutput,
});

/** Reserved namespace prefix for global connectors (userId = null) */
const GLOBAL_NAMESPACE_PREFIX = "global";

/** Separator between namespace and tool name (OpenAI requires ^[a-zA-Z0-9_-]+$) */
const TOOL_ID_SEPARATOR = "__";

/**
 * Creates a fully qualified tool ID from namespace and tool name.
 * Format: `{namespace}__{toolName}`
 * For global connectors: `global__{nameId}__{toolName}`
 * Uses `__` separator for OpenAI compatibility (requires ^[a-zA-Z0-9_-]+$)
 * @param {string} namespace - Connector namespace to embed without further normalization.
 * @param {string} toolName - Tool name to append without validation or escaping.
 * @param {boolean} isGlobal - Whether to prefix the global connector namespace.
 * @returns {string} Qualified tool identifier with the selected namespace prefix.
 */
const createToolId = (
  namespace: string,
  toolName: string,
  isGlobal: boolean
): string => {
  if (isGlobal) {
    return `${GLOBAL_NAMESPACE_PREFIX}${TOOL_ID_SEPARATOR}${namespace}${TOOL_ID_SEPARATOR}${toolName}`;
  }
  return `${namespace}${TOOL_ID_SEPARATOR}${toolName}`;
};

/**
 * Parses a tool ID back into its components.
 * Splits on `__` separator to get namespace and tool name.
 * For global tools, returns { isGlobal: true, namespace, toolName }
 * @param {string} toolId - Qualified identifier to split at the user or global namespace boundary.
 * @returns {{ isGlobal: boolean; namespace: string; toolName: string } | null} Parsed components, preserving empty components and later separators, or null when a required separator is missing.
 */
const parseToolId = (
  toolId: string
): {
  isGlobal: boolean;
  namespace: string;
  toolName: string;
} | null => {
  const firstSep = toolId.indexOf(TOOL_ID_SEPARATOR);
  if (firstSep === -1) {
    // No namespace, not an MCP tool.
    return null;
  }

  const firstPart = toolId.slice(0, firstSep);
  const rest = toolId.slice(firstSep + TOOL_ID_SEPARATOR.length);

  if (firstPart === GLOBAL_NAMESPACE_PREFIX) {
    // Global tool: global__{namespace}__{toolName}
    const secondSep = rest.indexOf(TOOL_ID_SEPARATOR);
    if (secondSep === -1) {
      // The global prefix must be followed by a namespace and a tool name.
      return null;
    }
    return {
      isGlobal: true,
      namespace: rest.slice(0, secondSep),
      toolName: rest.slice(secondSep + TOOL_ID_SEPARATOR.length),
    };
  }

  // User tool: {namespace}__{toolName}
  return {
    isGlobal: false,
    namespace: firstPart,
    toolName: rest,
  };
};
export { createToolId, parseToolId, GLOBAL_NAMESPACE_PREFIX };
