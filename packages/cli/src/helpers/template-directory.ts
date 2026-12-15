import { existsSync } from "node:fs";
import pathModule from "node:path";

const getCliPackageRoot = (): string => {
  const directory = import.meta.dirname;

  for (const relativePath of ["..", "../.."]) {
    const candidate = pathModule.resolve(directory, relativePath);
    if (existsSync(pathModule.join(candidate, "package.json"))) {
      return candidate;
    }
  }

  throw new Error("Could not locate the chat-js package root.");
};

export const requireTemplateDir = (name: string): string => {
  const cliRoot = getCliPackageRoot();
  const candidate = pathModule.join(cliRoot, "templates", name);
  if (existsSync(candidate)) {
    return candidate;
  }
  throw new Error(
    `Missing ChatJS template "${name}". Reinstall the CLI or run bun template:sync in a source checkout.`
  );
};
