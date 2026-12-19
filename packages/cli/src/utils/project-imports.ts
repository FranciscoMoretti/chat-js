import path from "node:path";
import ts from "typescript";
import {
  localImportTarget,
  resolveImports,
} from "../../../registry/src/ownership-imports";

// Source-only installations may not have a tsconfig yet. A configured app's
// path mappings (including inherited mappings) always take precedence.
export const projectConfig = (cwd: string, requireConfig = false) => {
  const file = path.resolve(cwd, "tsconfig.json");
  if (!requireConfig && !ts.sys.fileExists(file)) {
    return ts.parseJsonConfigFileContent(
      {
        compilerOptions: {
          allowJs: true,
          jsx: "preserve",
          moduleResolution: "bundler",
          paths: { "@/*": ["./*"] },
        },
        files: [],
      },
      ts.sys,
      cwd
    );
  }
  const config = ts.getParsedCommandLineOfConfigFile(
    file,
    { noEmit: true },
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic(diagnostic) {
        throw new Error(
          ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n")
        );
      },
    }
  );
  if (!config) {
    throw new Error(`Cannot read ${file}.`);
  }
  const errors = config.errors.filter(
    ({ code }) => code !== 18_003 && code !== 18_002
  );
  if (errors.length) {
    throw new Error(
      ts.formatDiagnostics(errors, {
        getCanonicalFileName: (name) => name,
        getCurrentDirectory: () => cwd,
        getNewLine: () => "\n",
      })
    );
  }
  return config;
};

export const projectImports = (cwd: string) => {
  const { options } = projectConfig(cwd);
  return (file: string, source: string, scope?: string) => {
    const result = resolveImports(file, source, cwd, options);
    if (scope === undefined || !result.unresolved.length) {
      return result;
    }
    // A retained schema needs its own helpers. An absent host module is outside
    // removal's scope. Let TypeScript expand aliases even when a helper is missing.
    const root = path.resolve(cwd, scope) + path.sep;
    const unresolved = result.unresolved.filter((specifier) => {
      if (specifier === "./<computed-module>") {
        return false;
      }
      let local = false;
      ts.resolveModuleName(specifier, path.resolve(cwd, file), options, {
        ...ts.sys,
        directoryExists: () => true,
        fileExists(candidate) {
          local ||=
            localImportTarget(path.relative(root, candidate)) !== undefined &&
            path.basename(candidate) !== "package.json";
          return false;
        },
      });
      return local;
    });
    return { ...result, unresolved };
  };
};
