import { existsSync } from "node:fs";
import pathModule from "node:path";

export const getCliPackageRoot = (): string => {
  const directory = import.meta.dirname;

  for (const relativePath of ["..", "../.."]) {
    const candidate = pathModule.resolve(directory, relativePath);
    if (existsSync(pathModule.join(candidate, "package.json"))) {
      return candidate;
    }
  }

  throw new Error("Could not locate the chat-js package root.");
};

export const findTemplateDir = (name: string): string | null => {
  const cliRoot = getCliPackageRoot();
  const candidate = pathModule.join(cliRoot, "templates", name);
  if (existsSync(candidate)) {
    return candidate;
  }
  return null;
};
