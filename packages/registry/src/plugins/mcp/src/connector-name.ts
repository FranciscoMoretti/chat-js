import { GLOBAL_NAMESPACE_PREFIX } from "@/chatjs/plugins/mcp/result";

const UNDERSCORE_COLLAPSE_REGEX = /_+/gu;
const UNDERSCORE_TRIM_REGEX = /^_|_$/gu;
const NON_ALPHANUMERIC_REGEX = /[^a-z0-9]/gu;

/** Maximum length for connector names */
const MCP_NAME_MAX_LENGTH = 20;

type GenerateMcpNameIdResult =
  | { ok: true; nameId: string }
  | { ok: false; error: "empty" | "reserved" };

/**
 * Generates a namespace (nameId) from a connector name.
 * Rules:
 * - Lowercase, replace non-alphanumeric with underscores
 * - Collapse consecutive underscores, trim leading/trailing
 * - Cannot equal "global" exactly (reserved for global connectors)
 * - Cannot result in empty string
 * @param {string} name - Connector display name to normalize; normalization does not enforce the separate maximum-length limit.
 * @returns {GenerateMcpNameIdResult} Normalized namespace or an empty/reserved-name rejection.
 */
const generateMcpNameId = (name: string): GenerateMcpNameIdResult => {
  const nameId = name
    .toLowerCase()
    .replaceAll(NON_ALPHANUMERIC_REGEX, "_")
    .replaceAll(UNDERSCORE_COLLAPSE_REGEX, "_")
    .replaceAll(UNDERSCORE_TRIM_REGEX, "");

  if (!nameId) {
    return { error: "empty", ok: false };
  }

  if (nameId === GLOBAL_NAMESPACE_PREFIX) {
    return { error: "reserved", ok: false };
  }

  return { nameId, ok: true };
};

export { generateMcpNameId, MCP_NAME_MAX_LENGTH };
