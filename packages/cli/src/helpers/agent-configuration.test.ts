import { expect, test } from "bun:test";
import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { enabledEveDefaultTools } from "../../../registry/agent-configuration";
import { writeAgentConfiguration } from "./agent-configuration";

test("native configuration preserves model settings without generating authored capabilities", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "chatjs-agent-config-"));
  try {
    await writeAgentConfiguration(
      cwd,
      {
        model: "test/model",
        reasoning: "high",
      },
      { web: true }
    );
    const source = await readFile(path.join(cwd, "agent/options.ts"), "utf-8");
    expect(source).toContain('model: "test/model"');
    expect(source).not.toContain("approval:");
    expect(source).not.toContain("modelIds");
    for (const directory of ["skills", "subagents", "instructions"]) {
      expect(access(path.join(cwd, "agent", directory))).rejects.toThrow();
    }
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test.each([
  ["always", 'approval: () => "user-approval"'],
  [
    "consequential",
    "approval: ({ toolAnnotations }) => toolAnnotations?.readOnlyHint",
  ],
])("preserves the explicit %s approval policy", async (approval, expected) => {
  const cwd = await mkdtemp(path.join(tmpdir(), "chatjs-agent-approval-"));
  try {
    await writeAgentConfiguration(cwd, { approval });
    expect(await readFile(path.join(cwd, "agent/agent.ts"), "utf-8")).toContain(
      expected
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test.each([undefined, true, false])(
  "generated agent enables native tools by default and honors override %s",
  async (defaultTools) => {
    const cwd = await mkdtemp(path.join(tmpdir(), "chatjs-agent-defaults-"));
    try {
      await writeAgentConfiguration(
        cwd,
        defaultTools === undefined ? undefined : { defaultTools }
      );
      const source = await readFile(path.join(cwd, "agent/agent.ts"), "utf-8");
      expect(source.includes("defaultTools: false")).toBe(
        defaultTools === false
      );
      expect(source).toContain("defineAgent(");
    } finally {
      await rm(cwd, { recursive: true, force: true });
    }
  }
);

test("writes native disable overrides only for unchecked defaults", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "chatjs-agent-defaults-"));
  try {
    await writeAgentConfiguration(cwd, {
      disabledDefaultTools: ["tool/bash", "tool/web_fetch"],
    });
    const source = await readFile(path.join(cwd, "agent/agent.ts"), "utf-8");
    expect(source).not.toContain("defaultTools");
    expect(source).not.toContain("disabledDefaultTools");
    const paths = ["bash.ts", "web_fetch.ts"].map((file) =>
      path.join(cwd, "agent/tools", file)
    );
    const overrides = await Promise.all(
      paths.map(async (file) => await readFile(file, "utf-8"))
    );
    const nativeOverride =
      'import { disableTool } from "eve/tools";\n\nexport default disableTool();\n';
    expect(overrides).toEqual([nativeOverride, nativeOverride]);
    expect(
      access(path.join(cwd, "agent/tools/read_file.ts"))
    ).rejects.toThrow();
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});

test("standalone defaults match the tool picker and generated overrides typecheck with a model or without one", async () => {
  const agentPackage = fileURLToPath(
    new URL("../../../agent/", import.meta.url)
  );
  // Resolve EVE and TypeScript through the standalone starter's workspace dependencies.
  const cwd = await mkdtemp(path.join(agentPackage, ".options-test-"));
  try {
    const settingsCases = [
      ["implicit", undefined],
      ["empty", {}],
      ["reasoning", { reasoning: "low", approval: "consequential" }],
      ["model", { model: "test/model", defaultTools: false }],
    ] as const;
    const entries = await Promise.all(
      settingsCases.map(async ([name, settings]) => {
        const directory = path.join(cwd, name);
        await writeAgentConfiguration(directory, settings);
        return path.join(directory, "agent/agent.ts");
      })
    );
    const implicit = await readFile(
      path.join(cwd, "implicit/agent/agent.ts"),
      "utf-8"
    );
    expect(implicit).toContain('model: "openai/gpt-5-mini"');
    expect(implicit).not.toContain("config-schema");
    expect(implicit).toBe(
      await readFile(path.join(cwd, "empty/agent/agent.ts"), "utf-8")
    );
    expect(implicit).not.toContain("defaultTools");
    expect(enabledEveDefaultTools().length).toBeGreaterThan(0);
    execFileSync(
      process.execPath,
      [
        fileURLToPath(import.meta.resolve("typescript/bin/tsc")),
        "--ignoreConfig",
        "--noEmit",
        "--strict",
        "--skipLibCheck",
        "--module",
        "preserve",
        "--target",
        "ESNext",
        ...entries,
      ],
      { cwd }
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}, 60_000);
