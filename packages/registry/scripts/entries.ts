import ts from "typescript";
import type { RegistryItem } from "shadcn/schema";
import { pluginDefinitionSchema, toolDefinitionSchema } from "../metadata";
import { gatewayDefinitionSchema } from "../src/gateways/definition";
import { sandboxDefinitionSchema } from "../sandbox-definition";
import { z } from "zod";
import { slotExports } from "./ui-slots";
import {
  slotModules,
  pluginEntryExports,
  pluginEntries,
} from "../plugin-entry";

export const diagnostics = (issues: readonly ts.Diagnostic[]) => {
  if (issues.length) {
    throw new Error(
      ts.formatDiagnostics(issues, {
        getCanonicalFileName: (name) => name,
        getCurrentDirectory: () => process.cwd(),
        getNewLine: () => "\n",
      })
    );
  }
};

export const hasValueExport = (
  program: ts.Program,
  source: ts.SourceFile | undefined,
  name: string
) => {
  const checker = program.getTypeChecker();
  const symbol = source && checker.getSymbolAtLocation(source);
  const entry =
    symbol &&
    checker
      .getExportsOfModule(symbol)
      .find((candidate) => candidate.name === name);
  if (!entry) {
    return false;
  }
  if (entry.valueDeclaration !== undefined) {
    return true;
  }
  return (
    entry.declarations?.some((node) => {
      if (ts.isExportAssignment(node)) {
        return true;
      }
      if (
        !ts.isExportSpecifier(node) ||
        node.isTypeOnly ||
        node.parent.parent.isTypeOnly
      ) {
        return false;
      }
      // A locally renamed type can look like a value at the final re-export.
      const target = checker.getAliasedSymbol(entry);
      // Isolated authoring checks have no host tree. Installed checks must
      // resolve the re-export to a real value before accepting it.
      return (
        target.valueDeclaration !== undefined ||
        (program.getCompilerOptions().noResolve === true &&
          !target.declarations)
      );
    }) === true
  );
};

const warnNearMisses = (definition: {
  readonly id: string;
  readonly files: readonly string[];
}) => {
  for (const { file } of pluginEntries) {
    const alternate = file.endsWith(".tsx") ? file.slice(0, -1) : `${file}x`;
    const root = `chatjs/plugins/${definition.id}/`;
    if (
      definition.files.includes(root + alternate) &&
      !definition.files.includes(root + file)
    ) {
      process.stderr.write(
        `Warning: ${definition.id}: ${alternate} is not registered. Use ${file} for this entry or move helpers into a subdirectory.\n`
      );
    }
  }
};

// Check the installed paths, including generated files, without loading any runtime entry.
export const checkEntries = (
  item: Readonly<RegistryItem>,
  files: readonly { target?: string; content: string }[],
  customModels = false
) => {
  const definition = z
    .union([
      pluginDefinitionSchema,
      toolDefinitionSchema,
      gatewayDefinitionSchema,
      sandboxDefinitionSchema,
    ])
    .parse(item.meta?.chatjs);
  const sources = new Map(
    files.flatMap(({ target, content }) =>
      target?.match(/\.[cm]?[jt]sx?$/u)
        ? [
            [
              target,
              ts.createSourceFile(
                target,
                content,
                ts.ScriptTarget.Latest,
                true
              ),
            ] as const,
          ]
        : []
    )
  );
  const options = {
    noLib: true,
    allowJs: true,
    noResolve: true,
    types: [],
    jsx: ts.JsxEmit.Preserve,
  };
  const program = ts.createProgram([...sources.keys()], options, {
    ...ts.createCompilerHost(options),
    getSourceFile: (file) => sources.get(file),
  });
  diagnostics(program.getSyntacticDiagnostics());
  const requireExport = (file: string, name: string) => {
    const source = program.getSourceFile(`~/${file}`);
    if (!hasValueExport(program, source, name)) {
      throw new Error(`${item.name}: expected export ${name} in ${file}`);
    }
  };
  switch (definition.kind) {
    case "gateway": {
      requireExport("chatjs/providers/gateway.ts", "Gateway");
      if (customModels) {
        requireExport("chatjs/providers/gateway/models.ts", "mapModel");
      }
      break;
    }
    case "sandbox": {
      requireExport("agent/sandbox.ts", "default");
      requireExport("agent/sandbox.ts", "environment");
      break;
    }
    case "tool": {
      const root = `chatjs/tools/${definition.id}/`;
      for (const tool of definition.tools) {
        requireExport(`${root}tool.ts`, tool.toolExport);
        if (tool.workflow) {
          requireExport(`agent/tools/${tool.toolExport}.ts`, "default");
        }
        if (tool.rendererExport !== undefined) {
          requireExport(`${root}renderer.tsx`, tool.rendererExport);
        }
        if (tool.definitionExport !== undefined) {
          requireExport(`${root}definition.ts`, tool.definitionExport);
        }
      }
      if (definition.availabilityExport !== undefined) {
        requireExport(`${root}availability.ts`, definition.availabilityExport);
      }
      if (definition.config) {
        requireExport(`${root}configuration-schema.ts`, "configSchema");
      }
      break;
    }
    case "plugin": {
      warnNearMisses(definition);
      for (const { file } of slotModules(definition)) {
        const target = `chatjs/plugins/${definition.id}/${file}`;
        const source = program.getSourceFile(`~/${target}`);
        for (const name of slotExports(target, source?.text ?? "")) {
          requireExport(target, name);
        }
      }
      for (const route of pluginEntryExports(definition)) {
        for (const name of route.exports) {
          requireExport(`chatjs/plugins/${definition.id}/${route.file}`, name);
        }
      }
      break;
    }
    default: {
      throw new Error("Missing item definition");
    }
  }
};
