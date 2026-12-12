import type { AuthProvider, Gateway } from "#cli/types";
import {
  describeChatConfig,
  starterChatDefaults,
} from "../../../web/starter-config";
import type { GatewayDefinition } from "../../../registry/src/gateways/definition";
import type { ReadonlyInput } from "./readonly-input";
import { builtInGateways } from "#cli/registry/gateways";

const defaultsFor = (
  input: ReadonlyInput<{
    gateway: string;
    gatewayDefaults?: GatewayDefinition["defaults"];
  }>
): ReadonlyInput<GatewayDefinition["defaults"]> => {
  if (input.gatewayDefaults) {
    return input.gatewayDefaults;
  }
  const gateway = builtInGateways.find(
    (item: ReadonlyInput<(typeof builtInGateways)[number]>): boolean =>
      item.meta.chatjs.id === input.gateway
  );
  if (!gateway) {
    throw new Error(`Missing registry defaults for gateway ${input.gateway}`);
  }
  return gateway.meta.chatjs.defaults;
};

const configPropertyPath = (prefix: string, key: string): string => {
  if (prefix === "") {
    return key;
  }
  return `${prefix}.${key}`;
};

const descriptions = describeChatConfig();

const INTEGER_SEPARATOR_THRESHOLD = 10_000;
const INDENTATION_STEP = 1;
const EMPTY_COLLECTION_LENGTH = 0;

const VALID_KEY_REGEX = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/u;

const formatKey = (key: string): string => {
  if (VALID_KEY_REGEX.test(key)) {
    return key;
  }
  return JSON.stringify(key);
};

const compareEntryKeys = (
  [left]: readonly [string, unknown],
  [right]: readonly [string, unknown]
): number => left.localeCompare(right);

const formatSymbol = (value: symbol): string => {
  const { description = "" } = value;
  if (description === "") {
    return "Symbol()";
  }
  return `Symbol(${description})`;
};

const formatNumber = (value: number): string => {
  if (
    Number.isSafeInteger(value) &&
    Math.abs(value) >= INTEGER_SEPARATOR_THRESHOLD
  ) {
    return String(value).replaceAll(/\d(?=(?:\d{3})+$)/gu, "$&_");
  }
  return String(value);
};

const formatOtherPrimitive = (value: unknown): string => {
  if (typeof value === "symbol") {
    return formatSymbol(value);
  }
  if (typeof value === "function" || typeof value === "bigint") {
    return value.toString();
  }
  return "undefined";
};

const formatPrimitive = (value: unknown): string => {
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    return formatNumber(value);
  }
  if (typeof value === "boolean") {
    return String(value);
  }
  return formatOtherPrimitive(value);
};

interface FormatIndentation {
  readonly indent: number;
  readonly spaces: string;
  readonly inner: string;
}

const formatArray = (
  values: readonly unknown[],
  indentation: FormatIndentation,
  serialize: (value: unknown, indent: number) => string
): string => {
  if (values.length === EMPTY_COLLECTION_LENGTH) {
    return "[]";
  }
  if (values.every((entry) => typeof entry === "string")) {
    return `[${values.map((entry): string => JSON.stringify(entry)).join(", ")}]`;
  }
  return `[\n${values
    .map(
      (entry): string =>
        `${indentation.inner}${serialize(entry, indentation.indent + INDENTATION_STEP)}`
    )
    .join(",\n")}\n${indentation.spaces}]`;
};

const formatObject = (
  value: object,
  indentation: FormatIndentation,
  serialize: (value: unknown, indent: number) => string
): string => {
  const entries = Object.entries(value).toSorted(compareEntryKeys);
  if (entries.length === EMPTY_COLLECTION_LENGTH) {
    return "{}";
  }
  return `{\n${entries
    .map(
      ([key, entry]: readonly [string, unknown]): string =>
        `${indentation.inner}${formatKey(key)}: ${serialize(entry, indentation.indent + INDENTATION_STEP)}`
    )
    .join(",\n")},\n${indentation.spaces}}`;
};

const formatValue = (value: unknown, indent: number): string => {
  const spaces = "  ".repeat(indent);
  const inner = "  ".repeat(indent + INDENTATION_STEP);
  if (value === null || typeof value !== "object") {
    return formatPrimitive(value);
  }
  if (Array.isArray(value)) {
    return formatArray(value, { indent, inner, spaces }, formatValue);
  }
  return formatObject(value, { indent, inner, spaces }, formatValue);
};

const generateConfig = (
  obj: object,
  indent: number,
  pathPrefix: string
): string => {
  const spaces = "  ".repeat(indent);

  return Object.entries(obj)
    .toSorted(compareEntryKeys)
    .map(([key, value]: readonly [string, unknown]): string => {
      const path = configPropertyPath(pathPrefix, key);
      const desc = descriptions.get(path);
      let comment = "";
      if (typeof desc === "string" && desc !== "") {
        comment = `${spaces}// ${desc}\n`;
      }

      if (
        typeof value === "object" &&
        value !== null &&
        !Array.isArray(value)
      ) {
        const nested = generateConfig(value, indent + INDENTATION_STEP, path);
        return `${comment}${spaces}${formatKey(key)}: {\n${nested}\n${spaces}},`;
      }

      return `${comment}${spaces}${formatKey(key)}: ${formatValue(value, indent)},`;
    })
    .join("\n");
};

const toConfigInput = (
  input: ReadonlyInput<{
    appName: string;
    appPrefix: string;
    appUrl: string;
    gateway: Gateway;
    gatewayDefaults?: GatewayDefinition["defaults"];
    auth: Record<AuthProvider, boolean>;
  }>
): {
  ai: {
    gateway: Gateway;
  };
  appName: string;
  appPrefix: string;
  appUrl: string;
  authentication: Readonly<Record<AuthProvider, boolean>>;
} => ({
  ai: {
    gateway: input.gateway,
  },
  appName: input.appName,
  appPrefix: input.appPrefix,
  appUrl: input.appUrl,
  authentication: input.auth,
});

export const buildConfigTs = (
  input: ReadonlyInput<{
    appName: string;
    appPrefix: string;
    appUrl: string;
    gateway: Gateway;
    gatewayDefaults?: GatewayDefinition["defaults"];
    auth: Record<AuthProvider, boolean>;
  }>
): { app: string; agent: string } => {
  const partial = toConfigInput(input);
  const { ai, ...appConfig } = partial;
  const defaults = defaultsFor(input);
  const { roles: _roles, ...gatewayDefaults } = defaults;
  const fullConfig = {
    ai: {
      ...gatewayDefaults,
      ...ai,
    },
  };

  return {
    app: `import type { AppConfig } from "./lib/web-config";

export default {
${generateConfig(starterChatDefaults(appConfig), INDENTATION_STEP, "")}
} satisfies AppConfig;
`,
    agent: `import { defineConfig } from "./lib/config-schema";

export default defineConfig({
${generateConfig(fullConfig, INDENTATION_STEP, "")}
});
`,
  };
};
