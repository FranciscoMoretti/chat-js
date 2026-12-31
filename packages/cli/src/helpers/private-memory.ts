import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
import {
  ignoredSourceDirectories,
  optionalDirectoryFiles,
  optionalFile,
} from "#cli/utils/installation-files";
import { requireTemplateDir } from "./template-directory";

const memoryEntry =
  /^agent\/(?:subagents\/[^/]+\/)*memory(?:\/[^/]+)?\.[cm]?[jt]s$/u;
const helper = "agent/lib/private-memory.ts";
const channelEntry = /^agent\/channels\/(?!eve\.)/u;

// Bind only the public EVE export in the new project's staging area. Preserve
// provider code, relative imports, source agent and native recipe verbatim.
const bindSlot = (file: string, source: string) => {
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
  const assignment = sourceFile.statements.find(ts.isExportAssignment);
  if (!assignment || assignment.isExportEquals === true) {
    throw new Error(
      `Use an EVE default export in ${file} to isolate shared turns.`
    );
  }
  const { expression } = assignment;
  const relative = path.posix.relative(
    path.posix.dirname(file),
    helper.replace(/\.ts$/u, "")
  );
  const specifier = relative.startsWith(".") ? relative : `./${relative}`;
  const declaration = `import { privateMemory } from "${specifier}";`;
  if (
    ts.isCallExpression(expression) &&
    ts.isIdentifier(expression.expression) &&
    expression.expression.text === "privateMemory" &&
    sourceFile.statements.some((statement) => {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        statement.moduleSpecifier.text !== specifier
      ) {
        return false;
      }
      const bindings = statement.importClause?.namedBindings;
      return (
        bindings &&
        ts.isNamedImports(bindings) &&
        bindings.elements.some(
          (item) => !item.propertyName && item.name.text === "privateMemory"
        )
      );
    })
  ) {
    return source;
  }
  const start = expression.getStart(sourceFile);
  return `${declaration}\n${source.slice(0, start)}privateMemory(${source.slice(start, expression.end)})${source.slice(expression.end)}`;
};

const bindSlots = async (
  root: string,
  mode: "web" | "standalone" | "verify"
) => {
  const files = await optionalDirectoryFiles(
    root,
    "agent",
    ignoredSourceDirectories
  );
  if (mode === "standalone" && !files.some((file) => channelEntry.test(file))) {
    return;
  }
  const slots = files.filter(
    (file) => memoryEntry.test(file) && !/\.d\.[cm]?ts$/u.test(file)
  );
  if (!slots.length) {
    return;
  }
  if (
    files.some(
      (file) =>
        file !== helper &&
        /^agent\/lib\/private-memory\.[cm]?[jt]s$/u.test(file)
    )
  ) {
    throw new Error("Conflicting private memory helper in agent/lib.");
  }
  const target = path.join(root, helper);
  const contents = await readFile(
    path.join(requireTemplateDir("agent"), "bindings/private-memory.ts"),
    "utf-8"
  );
  const existing = await optionalFile(target);
  if (existing === null && mode === "verify") {
    throw new Error(
      `Before attaching a shared channel, guard ${slots.join(", ")} using ${helper} or move these slots outside agent/. See https://chatjs.dev/docs/core/agent#private-memory.`
    );
  }
  if (existing === null) {
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, contents, { flag: "wx" });
  } else if (existing.toString() !== contents) {
    throw new Error(
      `Private memory binding conflicts with ${helper}. Move your helper before attaching the agent.`
    );
  }
  await Promise.all(
    slots.map(async (file) => {
      const entry = path.join(root, file);
      const source = await readFile(entry, "utf-8");
      const bound = bindSlot(file, source);
      if (source !== bound && mode === "verify") {
        throw new Error(
          `Wrap the default export of ${file} in privateMemory from ${helper} before attaching shared channels.`
        );
      }
      if (source !== bound) {
        await writeFile(entry, bound);
      }
    })
  );
};

export const bindPrivateMemory = async (root: string, web: boolean) => {
  await bindSlots(root, web ? "web" : "standalone");
};

// Adding a channel to an existing app must never rewrite the developer's memory.
export const checkChannelMemory = async (
  root: string,
  plugins: readonly { readonly files: readonly string[] }[]
) => {
  if (
    plugins.some((plugin) =>
      plugin.files.some((file) => channelEntry.test(file))
    )
  ) {
    await bindSlots(root, "verify");
  }
};
