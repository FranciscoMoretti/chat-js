import { readProviderLiteral } from "#cli/utils/provider-config";
import { bindPrivateMemory } from "./private-memory";
import { createHash } from "node:crypto";
import { isBuiltin } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
import { z } from "zod";
import {
  boardEntry,
  inlineOptions,
  nativeOptions,
  usesGatewayDefault,
  portableDefaults,
} from "./portable-options";
import { applyPortableDefaults } from "./agent-configuration";
import { isEveWorkerPath } from "../../../registry/eve-catalog";
import { isTestSource } from "../../../registry/test-source";
import {
  ignoredSourceDirectories,
  optionalDirectoryFiles,
  optionalFile,
} from "#cli/utils/installation-files";
import { preflight } from "#cli/utils/preflight";
import { runCommand } from "#cli/utils/run-command";
import { requireTemplateDir } from "./template-directory";
import { parseJsonObject, requireJsonObject } from "./json-object";

const hash = (text: string) => createHash("sha256").update(text).digest("hex");
const fingerprint = z.string().regex(/^[a-f0-9]{64}$/u);
// Receipts contain only fingerprints. Replay requires an explicit local source.
export const portableReceipt = z.strictObject({
  digest: fingerprint.optional(),
  host: z.record(z.string().refine(isEveWorkerPath), fingerprint),
});
type Receipt = z.infer<typeof portableReceipt>;

const entry = "agent/agent.ts";
const config = "agent/options.ts";
const instructions = "agent/instructions.md";
const http = "agent/channels/eve.ts";
const read = async (root: string, file: string) =>
  await readFile(path.join(root, file), "utf-8");

const workerFiles = async (root: string) => {
  const names = await optionalDirectoryFiles(
    root,
    "agent",
    ignoredSourceDirectories
  );
  const files = new Map<string, string>();
  await Promise.all(
    names.map(async (file) => {
      if (
        file
          .split("/")
          .some(
            (part) =>
              part.startsWith(".") || part === "AGENTS.md" || isTestSource(part)
          )
      ) {
        return;
      }
      if (!isEveWorkerPath(file) || /\.(?:pem|key|p12|pfx)$/iu.test(file)) {
        throw new Error(
          `Move private or unsupported files outside agent/ before importing: ${file}`
        );
      }
      const content = await read(root, file);
      if (content.includes("\uFFFD") || content.includes("\0")) {
        throw new Error(`Expected UTF-8 agent source in ${file}.`);
      }
      files.set(file, content);
    })
  );
  return files;
};

const importsFor = (
  files: Map<string, string>,
  manifest: Record<string, unknown>
) => {
  const deps = requireJsonObject(manifest.dependencies, "Agent dependencies");
  const packages = new Map<string, string>();
  for (const [file, source] of files) {
    if (!/\.[cm]?[jt]sx?$/u.test(file)) {
      continue;
    }
    for (const { fileName: specifier } of ts.preProcessFile(source, true, true)
      .importedFiles) {
      if (isBuiltin(specifier)) {
        continue;
      }
      if (specifier.startsWith(".")) {
        const resolution = ts.resolveModuleName(
          specifier,
          file,
          {
            moduleResolution: ts.ModuleResolutionKind.Bundler,
            allowJs: true,
            resolveJsonModule: true,
          },
          {
            fileExists: (target) => files.has(target),
            readFile: (target) => files.get(target),
          }
        );
        if (!resolution.resolvedModule) {
          throw new Error(
            `${file} imports ${specifier}. Keep portable helpers inside agent/ and application imports in the host.`
          );
        }
        continue;
      }
      const name = specifier
        .split("/")
        .slice(0, specifier.startsWith("@") ? 2 : 1)
        .join("/");
      if (name === "eve") {
        continue;
      }
      const version = deps[name];
      if (
        typeof version !== "string" ||
        !/^[~^]?\d+\.\d+\.\d+(?:-[\w.-]+)?$/u.test(version)
      ) {
        throw new Error(
          `${file} imports ${specifier}. Declare ${name} with an npm version in dependencies or move the integration to the application.`
        );
      }
      packages.set(name, version);
    }
  }
  return Object.fromEntries(
    [...packages].toSorted(([a], [b]) => a.localeCompare(b))
  );
};

const detachBoard = async (files: Map<string, string>) => {
  if (!boardEntry(files.get(entry) ?? "")) {
    throw new Error(
      "Custom Board binding in agent/agent.ts. Use the standard withBoardThreads(agentOptions) entry and keep authored behavior in agent/options.ts and agent/lib/."
    );
  }
  const manifest = await read(
    requireTemplateDir("agent"),
    "board-threads.json"
  );
  const expected = z
    .record(z.string().refine(isEveWorkerPath), fingerprint)
    .parse(JSON.parse(manifest));
  for (const [file, digest] of Object.entries(expected)) {
    const text = files.get(file);
    if (text === undefined || hash(text.trim()) !== digest) {
      throw new Error(
        `Board binding ${file} changed or is missing. Separate your edits from the installed channel before switching apps.`
      );
    }
    files.delete(file);
  }
};

const inheritsGateway = (options: ts.ObjectLiteralExpression) =>
  options.properties.some(
    (property) =>
      ts.isPropertyAssignment(property) &&
      usesGatewayDefault(property.initializer)
  );

const inheritedGatewayModel = async (root: string) => {
  const file = "chatjs/providers/gateway-defaults.ts";
  await preflight(root, [file]);
  return z
    .object({ defaultModel: z.string() })
    .parse(await readProviderLiteral(root, file, "gatewayModelDefaults"))
    .defaultModel;
};

// An imported web project can be a source again. Leave its host files behind,
// and surface edits to those files instead of silently treating them as portable.
export const readPortableAgent = async (directory: string) => {
  const root = path.resolve(directory);
  await preflight(root, ["package.json", config, "chatjs/agent-recipe.json"]);
  const pkg = parseJsonObject(
    await read(root, "package.json"),
    "Agent manifest"
  );
  const recipe = await optionalFile(
    path.join(root, "chatjs/agent-recipe.json")
  );
  const previous = recipe
    ? portableReceipt
        .optional()
        .parse(parseJsonObject(recipe.toString(), "Agent recipe").portable)
    : undefined;
  const files = await workerFiles(root);
  const scaffold = path.join(requireTemplateDir("agent"), "scaffold");
  const attached =
    files.has("agent/channels/board-threads.ts") &&
    previous?.host["agent/channels/board-threads.ts"] === undefined;
  if (attached) {
    await detachBoard(files);
  }
  const original = files.get(entry);
  if (original === undefined || original === "") {
    throw new Error(
      "Missing agent/agent.ts. Provide a project with a native EVE entry."
    );
  }
  const web = previous?.host[entry] !== undefined;
  if (previous) {
    for (const [name, expected] of Object.entries(previous.host)) {
      const current = files.get(name);
      if (current === undefined || hash(current) !== expected) {
        throw new Error(
          `Host file ${name} changed. Keep that customization in the original project or move reusable code into an agent module before switching apps.`
        );
      }
      files.delete(name);
    }
  } else {
    if (files.has(http)) {
      if (files.get(http) !== (await read(scaffold, http))) {
        throw new Error(
          "Custom agent/channels/eve.ts authentication conflicts with the target. Compose it explicitly in the destination."
        );
      }
      files.delete(http);
    }
    if (files.get(instructions) === (await read(scaffold, instructions))) {
      files.delete(instructions);
    }
  }
  const separateOptions = web || attached;
  const options = separateOptions
    ? nativeOptions(await read(root, config))
    : inlineOptions(original);
  if (separateOptions) {
    files.delete(config);
  }
  files.delete(entry);
  const { fields, selection, interactive } = portableDefaults(
    options,
    web && inheritsGateway(options)
      ? await inheritedGatewayModel(root)
      : undefined
  );
  const packages = importsFor(files, pkg);
  const digest = hash(
    JSON.stringify([
      [...fields],
      packages,
      [...files].toSorted(([a], [b]) => a.localeCompare(b)),
    ])
  );
  return { files, fields, packages, selection, interactive, digest };
};

type PortableAgent = Awaited<ReturnType<typeof readPortableAgent>>;

// Fresh projects have host bindings but no external source digest for replay.
export const fingerprintHost = async (
  root: string,
  paths: ReadonlySet<string>
) =>
  Object.fromEntries(
    [...(await workerFiles(root))]
      .filter(([file]) => paths.has(file))
      .map(([file, content]) => [file, hash(content)])
  );

// Install last, in the CLI's disposable stage. Formatting and EVE installs
// cannot rewrite imported code, and all host paths are known at this point.
export const installPortableAgent = async (
  root: string,
  agent: PortableAgent,
  web = false
): Promise<Receipt> => {
  const host = await workerFiles(root);
  const optionsFile = web ? config : entry;
  const configPath = path.join(root, optionsFile);
  const generated = await read(root, optionsFile);
  const merged = applyPortableDefaults(generated, agent.fields, web);
  await preflight(root, [...agent.files.keys()]);
  const placeholder = await read(
    path.join(requireTemplateDir("agent"), "scaffold"),
    instructions
  );
  const occupied = new Set([...host.keys()].map((file) => file.toLowerCase()));
  for (const file of agent.files.keys()) {
    if (occupied.has(file.toLowerCase())) {
      if (file === instructions && host.get(file) === placeholder) {
        host.delete(file);
      } else {
        throw new Error(
          `Agent source conflicts with ${file}. Choose a different capability or rename the authored module.`
        );
      }
    }
    occupied.add(file.toLowerCase());
  }
  const manifest = path.join(root, "package.json");
  const pkg = parseJsonObject(
    await readFile(manifest, "utf-8"),
    "Project manifest"
  );
  const deps = requireJsonObject(pkg.dependencies, "Project dependencies");
  let changed = false;
  for (const [name, version] of Object.entries(agent.packages)) {
    if (deps[name] === version) {
      continue;
    }
    if (deps[name] !== undefined) {
      throw new Error(
        `Agent needs ${name}@${version}. Align it with the application's ${name} dependency before attaching.`
      );
    }
    deps[name] = version;
    changed = true;
  }
  if (changed) {
    await writeFile(manifest, `${JSON.stringify(pkg, null, 2)}\n`);
    await runCommand("bun", ["install", "--ignore-scripts"], root);
  }
  await writeFile(configPath, merged);
  await Promise.all(
    [...agent.files].map(async ([file, content]) => {
      const target = path.join(root, file);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, content, {
        flag: file === instructions ? "w" : "wx",
      });
    })
  );
  host.delete(optionsFile);
  // Fingerprint host slots after memory policy is applied, so switching apps
  // can verify both user-authored slots and registry-provided host slots.
  await bindPrivateMemory(root, web);
  return {
    digest: agent.digest,
    host: await fingerprintHost(root, new Set(host.keys())),
  };
};
