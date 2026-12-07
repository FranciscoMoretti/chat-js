import { parsePackageJson } from "../../cli/src/helpers/package-manifest";
import {
  combinationCases,
  pluginPrerequisites,
} from "../scripts/installation-cases";
import { dependencyName } from "@chat-js/registry-validation/ownership";
import { beforeAll, expect, test } from "bun:test";
import { registry } from "../registry";
import { pluginDefinitionSchema, toolDefinitionSchema } from "../metadata";
import { itemClaims } from "../src/installation-ownership";
import { targetPath } from "../src/file-ownership";
import {
  validationDependencyFixtures,
  prepareValidationCore,
  renderValidationProject,
} from "../scripts/validation-project";
import { typecheckProject } from "@chat-js/registry-validation";
import { GATEWAYS } from "../../cli/src/types";

const plugins = registry.items.flatMap((item) => {
  const parsed = pluginDefinitionSchema.safeParse(item.meta?.chatjs);
  return parsed.success ? [parsed.data] : [];
});
const prepared = { core: new Map<string, Uint8Array>() };
beforeAll(async () => {
  prepared.core = await prepareValidationCore();
});

for (const gateway of GATEWAYS) {
  test(`${gateway}: the manifest-derived empty installation typechecks`, async () => {
    const { files } = await renderValidationProject(prepared.core, {
      gateway,
      storage: { source: "memory", options: {} },
      plugins: [],
      tools: [],
    });
    expect(
      [...files.keys()].filter((file) => file.startsWith("chatjs/plugins/"))
    ).toEqual([]);
    expect(files.has("chatjs/ui/search/search-results-view.tsx")).toBe(false);
    expect(
      typecheckProject(files, validationDependencyFixtures).diagnostics
    ).toEqual([]);
  }, 60_000);
}

for (const selection of [
  [],
  ["streamdown-math"],
  ["streamdown-mermaid"],
  ["streamdown-math", "streamdown-mermaid"],
]) {
  test(`Markdown installation includes only selected adapters: ${selection.join(", ") || "bare"}`, async () => {
    const { files } = await renderValidationProject(prepared.core, {
      gateway: "openai",
      storage: { source: "memory", options: {} },
      tools: [],
      plugins: selection,
    });
    const decode = (path: string) => new TextDecoder().decode(files.get(path));
    const { dependencies } = parsePackageJson(decode("package.json"));
    expect(dependencies).toHaveProperty("streamdown");
    expect(dependencies).toHaveProperty("@streamdown/code");
    for (const adapter of ["math", "mermaid"]) {
      const id = `streamdown-${adapter}`;
      const selected = selection.includes(id);
      expect(dependencies?.[`@streamdown/${adapter}`] !== undefined).toBe(
        selected
      );
      expect(files.has(`chatjs/plugins/${id}/chat-ui.ts`)).toBe(selected);
      expect(
        decode("chatjs/generated/installed-chat-ui.ts").includes(
          `/plugins/${id}/chat-ui`
        )
      ).toBe(selected);
    }
    expect(dependencies?.katex !== undefined).toBe(
      selection.includes("streamdown-math")
    );
  });
}

for (const viewers of [
  [],
  ["image-viewer", "video-viewer", "spreadsheet-viewer"],
]) {
  test(`attach-workspace-file installs with viewers=${viewers.length > 0}`, async () => {
    const output = await renderValidationProject(prepared.core, {
      gateway: "openai",
      storage: { source: "vercel-blob", options: {} },
      tools: ["attach-workspace-file"],
      plugins: viewers,
    });
    expect(
      typecheckProject(output.files, validationDependencyFixtures).diagnostics
    ).toEqual([]);
    expect(output.files.has("chatjs/tools/attach-workspace-file/tool.ts")).toBe(
      true
    );
    expect(
      output.files.has("chatjs/tools/attach-workspace-file/import.ts")
    ).toBe(true);
    expect(
      new TextDecoder().decode(output.files.get("chatjs/generated/tools.ts"))
    ).toContain("import_file");
    expect(output.files.has("chatjs/tools/text-documents/tool.ts")).toBe(false);
    expect(output.files.has("components/file-artifact-card.tsx")).toBe(true);
  }, 60_000);
}

test("deep-research installs native files without search adapters, provisioned storage, or viewers", async () => {
  const { files } = await renderValidationProject(prepared.core, {
    gateway: "vercel",
    storage: { source: "memory", options: {} },
    plugins: [],
    tools: ["deep-research"],
  });
  expect(
    typecheckProject(files, validationDependencyFixtures).diagnostics
  ).toEqual([]);
  expect(files.has("chatjs/tools/attach-workspace-file/tool.ts")).toBe(false);
  expect(files.has("chatjs/tools/tavily-search/tool.ts")).toBe(false);
  expect(files.has("chatjs/tools/text-documents/tool.ts")).toBe(false);
  expect(files.has("agent/tools/deepResearch.ts")).toBe(true);
  expect(files.has("agent/lib/research/configuration.ts")).toBe(true);
  expect(files.has("agent/subagents/researcher/agent.ts")).toBe(false);
  expect(files.has("chatjs/tools/deep-research/renderer.tsx")).toBe(true);
  const descriptor = toolDefinitionSchema.parse(
    JSON.parse(
      new TextDecoder().decode(
        files.get("chatjs/tools/deep-research/chatjs.json")
      )
    )
  );
  expect(descriptor.requiresChatJS).toBe(false);
  expect(descriptor.requiresTools).toEqual([]);
  expect(descriptor.requiresStorage).toBeUndefined();
  expect(descriptor.native?.dependencies).toEqual(["eve", "zod"]);
}, 60_000);

for (const plugin of plugins) {
  test(`${plugin.id}: catalog-derived plugin selection typechecks without omitted plugins`, async () => {
    const selected = pluginPrerequisites([plugin.id]);
    const output = await renderValidationProject(prepared.core, {
      ...(plugin.id === "board-search" && {
        app: { kind: "board" as const, backend: "managed" as const },
      }),
      gateway: "openai",
      tools: [],
      plugins: selected,
      storage: {
        source: selected.some(
          (id) =>
            plugins.find((candidate) => candidate.id === id)?.requiresStorage
        )
          ? "vercel-blob"
          : "memory",
        options: {},
      },
    });
    const selectedNames = new Set(output.items.map((item) => item.name));
    const selectedTargets = new Set(
      output.items.flatMap(itemClaims).map((claim) => targetPath(claim.target))
    );
    for (const item of registry.items.filter(
      (candidate) =>
        !selectedNames.has(candidate.name) &&
        pluginDefinitionSchema.safeParse(candidate.meta?.chatjs).success
    )) {
      for (const claim of itemClaims(item)) {
        const target = targetPath(claim.target);
        if (!selectedTargets.has(target)) {
          expect(output.files.has(target)).toBe(false);
        }
      }
    }
    expect(
      typecheckProject(output.files, validationDependencyFixtures).diagnostics
    ).toEqual([]);
    if (plugin.id === "board-search") {
      expect(output.files.has("chatjs/ui/search/search-results-view.tsx")).toBe(
        true
      );
      expect(output.files.has("agent/hooks/search.ts")).toBe(false);
    }
    if (plugin.id === "search") {
      output.files.delete("chatjs/plugins/search/router.ts");
      expect(
        typecheckProject(
          output.files,
          validationDependencyFixtures
        ).diagnostics.some((diagnostic) => diagnostic.code === 2307)
      ).toBe(true);
    }
  }, 60_000);
}

test("tool composition retains registry dependencies and cannot borrow undeclared packages", async () => {
  const output = await renderValidationProject(prepared.core, {
    gateway: "openai",
    storage: { source: "memory", options: {} },
    plugins: ["feedback"],
    tools: ["deep-research"],
  });
  expect(
    output.items
      .find((item) => item.name === "deep-research")
      ?.dependencies?.map(dependencyName)
  ).toContain("lucide-react");
  expect(
    typecheckProject(output.files, validationDependencyFixtures).diagnostics
  ).toEqual([]);
  output.files.set(
    "undeclared.ts",
    new TextEncoder().encode('export { missing } from "@fixture/undeclared";')
  );
  expect(
    typecheckProject(
      output.files,
      validationDependencyFixtures
    ).diagnostics.some(
      (diagnostic) =>
        diagnostic.code === 2307 && diagnostic.file === "undeclared.ts"
    )
  ).toBe(true);
}, 60_000);

for (const scenario of combinationCases) {
  test(`${scenario.name}: metadata-derived composition typechecks`, async () => {
    const output = await renderValidationProject(
      prepared.core,
      scenario.selection
    );
    expect(
      typecheckProject(output.files, validationDependencyFixtures).diagnostics
    ).toEqual([]);
  }, 60_000);
}

test("plugin removal and reinstall preserve a type-correct app with retained schemas", async () => {
  const { mkdtemp, mkdir, rm, writeFile } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { default: path } = await import("node:path");
  const { readProjectFiles } = await import("@chat-js/registry-validation");
  const { removePlugins } = await import("../../cli/src/utils/remove-plugins");
  const { recordInstalledSource } =
    await import("../../cli/src/utils/source-receipt");
  const { syncPlugins } = await import("../../cli/src/utils/sync-plugins");
  const output = await renderValidationProject(prepared.core, {
    gateway: "openai",
    storage: { source: "memory", options: {} },
    plugins: ["projects", "sharing", "mcp"],
    tools: [],
  });
  const root = await mkdtemp(path.join(tmpdir(), "chatjs-plugin-lifecycle-"));
  try {
    const writeSources = async (files: ReadonlyMap<string, Uint8Array>) => {
      await Promise.all(
        [...files].map(async ([file, source]) => {
          await mkdir(path.dirname(path.join(root, file)), { recursive: true });
          await writeFile(path.join(root, file), source);
        })
      );
    };
    await writeSources(output.files);
    await recordInstalledSource(root, [...output.files.keys()]);
    await removePlugins(root, ["projects", "sharing", "mcp"]);
    const removed = await readProjectFiles(root);
    expect(
      typecheckProject(removed, validationDependencyFixtures).diagnostics
    ).toEqual([]);
    expect(
      new TextDecoder().decode(
        removed.get("chatjs/generated/installed-database.ts")
      )
    ).toContain("project-schema.ts");
    const pluginSources = new Map(
      [...output.files].filter(
        ([file]) =>
          file.startsWith("chatjs/plugins/") ||
          file.startsWith("agent/") ||
          file.startsWith("app/")
      )
    );
    await writeSources(pluginSources);
    await syncPlugins(root);
    expect(
      typecheckProject(
        await readProjectFiles(root),
        validationDependencyFixtures
      ).diagnostics
    ).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 60_000);

for (const sandbox of ["default", "vercel", "docker", "just-bash"]) {
  test(`native ${sandbox} environment generates a type-correct agent`, async () => {
    const output = await renderValidationProject(prepared.core, {
      gateway: "openai",
      storage: { source: "memory", options: {} },
      plugins: [],
      tools: [],
      sandbox,
    });
    expect(output.files.has("agent/sandbox.ts")).toBe(true);
    expect(
      [...output.files.keys()].some((file) =>
        file.startsWith("chatjs/providers/sandbox/")
      )
    ).toBe(false);
    expect(
      typecheckProject(output.files, validationDependencyFixtures).diagnostics
    ).toEqual([]);
  }, 60_000);
}

for (const media of ["image", "video"]) {
  for (const withViewer of [false, true]) {
    test(`${media} generation installs and typechecks with viewer=${withViewer}`, async () => {
      const { files } = await renderValidationProject(prepared.core, {
        gateway: "vercel",
        storage: { source: "vercel-blob", options: {} },
        tools: [`generate-${media}`],
        plugins: withViewer ? [`${media}-viewer`] : [],
      });
      expect(files.has(`chatjs/tools/generate-${media}/renderer.tsx`)).toBe(
        true
      );
      expect(
        files.has(`chatjs/plugins/${media}-viewer/viewer-action.tsx`)
      ).toBe(withViewer);
      const registrations = new TextDecoder().decode(
        files.get("chatjs/generated/installed-chat-ui.ts")
      );
      expect(registrations.includes(`${media}ViewerClient`)).toBe(withViewer);
      expect(
        typecheckProject(files, validationDependencyFixtures).diagnostics
      ).toEqual([]);
    }, 60_000);
  }
}
