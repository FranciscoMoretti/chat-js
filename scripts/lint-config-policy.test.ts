import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";

const root = path.resolve(import.meta.dir, "..");
const childDeadlineMs = 10_000;
const testDeadlineMs = 30_000;
const fixtureEnv = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_"))
);
const presetNames = [
  "core",
  "typed-javascript",
  "react",
  "next",
  "tanstack",
] as const;
const boardToolFiles = [
  "edit_file",
  "end_turn",
  "github_issue",
  "read_fixture_policy",
  "setup_steps",
].map((id) => `agent/tools/${id}.ts`);
const toolFiles = ["agent/tools/deepResearch.ts", "agent/tools/otherTool.ts"];
const compliantImports =
  'import { Zulu, alpha } from "members";\nimport Zebra from "zebra";\nimport apple from "apple";\nexport const chosen = [Zulu, alpha, Zebra, apple];\n';

const runNative = async (
  cwd: string,
  executable: "oxfmt" | "oxlint",
  args: readonly string[]
): Promise<{ output: string; exitCode: number }> => {
  const child = Bun.spawn(
    [
      process.execPath,
      "--bun",
      path.join(root, `node_modules/${executable}/bin/${executable}`),
      ...args,
    ],
    { cwd, stderr: "pipe", stdout: "pipe" }
  );
  const deadline = setTimeout(() => {
    child.kill("SIGKILL");
  }, childDeadlineMs);
  try {
    const [output, errors, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    expect(errors).toBe("");
    return { exitCode, output };
  } finally {
    clearTimeout(deadline);
    child.kill("SIGKILL");
    await child.exited;
  }
};

const writeConfig = async (temporary: string, source: string) => {
  await writeFile(
    path.join(temporary, "oxlint.config.ts"),
    `import config from ${JSON.stringify(path.join(root, source))};\nexport default { ...config, options: { ...config.options, typeAware: false } };\n`
  );
};

const writeHookFixture = async (temporary: string): Promise<void> => {
  await mkdir(path.join(temporary, "scripts"));
  await writeFile(
    path.join(temporary, "scripts/ai-post-codegen.sh"),
    await readFile(path.join(root, "scripts/ai-post-codegen.sh"), "utf-8")
  );
  await writeFile(
    path.join(temporary, "scripts/ai-handoff.ts"),
    await readFile(path.join(root, "scripts/ai-handoff.ts"), "utf-8")
  );
  await symlink(
    path.join(root, "node_modules"),
    path.join(temporary, "node_modules")
  );
  await writeConfig(temporary, "oxlint.config.ts");
  await writeFile(
    path.join(temporary, "oxfmt.config.ts"),
    `import config from ${JSON.stringify(path.join(root, "oxfmt.config.ts"))};\nexport default config;\n`
  );
};

const runAgentHook = async (
  temporary: string,
  mode: "edit" | "start" | "check",
  payload: unknown,
  env = fixtureEnv,
  host?: "claude"
): Promise<{ exitCode: number; output: string; errors: string }> => {
  const hostArgs: string[] = [];
  if (host === "claude") {
    hostArgs.push(host);
  } else if (
    typeof payload === "object" &&
    payload !== null &&
    "conversation_id" in payload
  ) {
    hostArgs.push("cursor");
  }
  const child = Bun.spawn(
    [
      "bash",
      path.join(temporary, "scripts/ai-post-codegen.sh"),
      mode,
      ...hostArgs,
    ],
    {
      cwd: path.join(temporary, "scripts"),
      env,
      stdin: new Blob([JSON.stringify(payload)]),
      stdout: "pipe",
      stderr: "pipe",
    }
  );
  const deadline = setTimeout(() => {
    child.kill("SIGKILL");
  }, childDeadlineMs);
  try {
    const [output, errors, exitCode] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    return { errors, exitCode, output };
  } finally {
    clearTimeout(deadline);
    child.kill("SIGKILL");
    await child.exited;
  }
};

const hookCommand = (
  mode: "start" | "edit" | "check",
  rootCommand = '"$(git rev-parse --show-toplevel)"',
  host = ""
) => ({
  type: "command",
  command: `${rootCommand}/scripts/ai-post-codegen.sh ${mode}${host ? ` ${host}` : ""}`,
});

test("agent configurations invoke the maintained hook modes", async () => {
  const codex: unknown = JSON.parse(
    await readFile(path.join(root, ".codex/hooks.json"), "utf-8")
  );
  const claude: unknown = JSON.parse(
    await readFile(path.join(root, ".claude/settings.json"), "utf-8")
  );
  const cursor: unknown = JSON.parse(
    await readFile(path.join(root, ".cursor/hooks.json"), "utf-8")
  );
  expect(codex).toMatchObject({
    hooks: {
      UserPromptSubmit: [{ hooks: [hookCommand("start")] }],
      PostToolUse: [{ matcher: "apply_patch", hooks: [hookCommand("edit")] }],
      Stop: [{ hooks: [hookCommand("check")] }],
    },
  });
  expect(claude).toMatchObject({
    hooks: {
      UserPromptSubmit: [
        { hooks: [hookCommand("start", '"$CLAUDE_PROJECT_DIR"', "claude")] },
      ],
      PostToolUse: [
        {
          matcher: "Write|Edit|MultiEdit",
          hooks: [hookCommand("edit", '"$CLAUDE_PROJECT_DIR"', "claude")],
        },
      ],
      Stop: [
        { hooks: [hookCommand("check", '"$CLAUDE_PROJECT_DIR"', "claude")] },
      ],
    },
  });
  expect(cursor).toMatchObject({
    hooks: {
      beforeSubmitPrompt: [
        {
          command: "bash scripts/ai-post-codegen.sh start cursor",
          timeout: 60,
        },
      ],
      afterFileEdit: [{ command: "bash scripts/ai-post-codegen.sh edit" }],
      stop: [
        {
          command: "bash scripts/ai-post-codegen.sh check cursor",
          timeout: 600,
          loop_limit: 1,
        },
      ],
    },
  });
});

test.each(["codex", "cursor", "claude"])(
  "%s edit hook fixes only the edited file, even from a nested directory",
  async (host) => {
    const temporary = await mkdtemp(path.join(tmpdir(), "chatjs-edit-hook-"));
    const untouched = "export  const untouched={answer:0}\n";
    try {
      await writeHookFixture(temporary);
      await writeFile(
        path.join(temporary, "edited.ts"),
        "export  const chosen={answer:42}\n"
      );
      await writeFile(path.join(temporary, "untouched.ts"), untouched);
      const payloads = {
        codex: {
          hook_event_name: "PostToolUse",
          tool_name: "apply_patch",
          tool_input: {
            command:
              "*** Begin Patch\n*** Update File: edited.ts\n@@\n+export  const chosen={answer:42}\n*** End Patch",
          },
        },
        claude: {
          hook_event_name: "PostToolUse",
          tool_name: "Edit",
          tool_input: { file_path: path.join(temporary, "edited.ts") },
        },
        cursor: { file_path: path.join(temporary, "edited.ts") },
      };
      const result = await runAgentHook(
        temporary,
        "edit",
        payloads[host],
        fixtureEnv,
        host === "claude" ? "claude" : undefined
      );
      expect(result.exitCode, result.errors).toBe(0);
      expect(await readFile(path.join(temporary, "edited.ts"), "utf-8")).toBe(
        "export const chosen = { answer: 42 };\n"
      );
      expect(
        await readFile(path.join(temporary, "untouched.ts"), "utf-8")
      ).toBe(untouched);
    } finally {
      await rm(temporary, { force: true, recursive: true });
    }
  },
  testDeadlineMs
);

test(
  "deletion-only hooks do not fall back to fixing the whole repository",
  async () => {
    const temporary = await mkdtemp(path.join(tmpdir(), "chatjs-delete-hook-"));
    const untouched = "export  const untouched={answer:0}\n";
    try {
      await writeHookFixture(temporary);
      await writeFile(path.join(temporary, "untouched.ts"), untouched);
      const result = await runAgentHook(temporary, "edit", {
        hook_event_name: "PostToolUse",
        tool_name: "apply_patch",
        tool_input:
          "*** Begin Patch\n*** Delete File: deleted.ts\n*** End Patch",
      });
      expect(result.exitCode, result.errors).toBe(0);
      expect(
        await readFile(path.join(temporary, "untouched.ts"), "utf-8")
      ).toBe(untouched);
    } finally {
      await rm(temporary, { force: true, recursive: true });
    }
  },
  testDeadlineMs
);

test(
  "Codex receives remaining lint errors through hook stderr and exit code 2",
  async () => {
    const temporary = await mkdtemp(path.join(tmpdir(), "chatjs-error-hook-"));
    try {
      await writeHookFixture(temporary);
      await writeFile(
        path.join(temporary, "edited.ts"),
        "export const execute = (source: string): unknown => eval(source);\n"
      );
      const result = await runAgentHook(temporary, "edit", {
        hook_event_name: "PostToolUse",
        tool_name: "apply_patch",
        tool_input:
          "*** Begin Patch\n*** Update File: edited.ts\n@@\n+eval(source);\n*** End Patch",
      });
      expect(result.exitCode, result.errors).toBe(2);
      expect(result.errors).toContain("no-eval");
    } finally {
      await rm(temporary, { force: true, recursive: true });
    }
  },
  testDeadlineMs
);

test.each(["start", "edit", "check"] as const)(
  "Cursor skips imported Claude %s hooks",
  async (mode) => {
    const temporary = await mkdtemp(
      path.join(tmpdir(), "chatjs-imported-hook-")
    );
    const untouched = "export  const untouched={answer:0}\n";
    try {
      await writeHookFixture(temporary);
      await writeFile(path.join(temporary, "untouched.ts"), untouched);
      const payload = {
        conversation_id: "imported-fixture",
        file_path: path.join(temporary, "untouched.ts"),
        status: "completed",
      };
      const cursorEnv = { ...fixtureEnv, CURSOR_VERSION: "test" };
      const imported = await runAgentHook(
        temporary,
        mode,
        payload,
        cursorEnv,
        "claude"
      );
      expect(imported.exitCode).toBe(0);
      expect(imported.errors).toBe("");
      expect(imported.output.trim()).toBe(
        mode === "start" ? '{"continue":true}' : "{}"
      );
      expect(
        await readFile(path.join(temporary, "untouched.ts"), "utf-8")
      ).toBe(untouched);
      if (mode === "edit") {
        const native = await runAgentHook(temporary, mode, payload, cursorEnv);
        expect(native.exitCode, native.errors).toBe(0);
        expect(
          await readFile(path.join(temporary, "untouched.ts"), "utf-8")
        ).toBe("export const untouched = { answer: 0 };\n");
      }
    } finally {
      await rm(temporary, { force: true, recursive: true });
    }
  },
  testDeadlineMs
);

const expectHookFailure = (
  result: { exitCode: number; output: string; errors: string },
  cursor: boolean,
  message: string
): void => {
  expect(result.exitCode).toBe(cursor ? 0 : 2);
  if (cursor) {
    const response: unknown = JSON.parse(result.output);
    expect(response).toHaveProperty("followup_message");
    expect(result.output).toContain(message);
  } else {
    expect(result.errors).toContain(message);
    expect(result.output).toBe("");
  }
};

const expectHookNotice = (
  result: { exitCode: number; output: string; errors: string },
  cursor: boolean,
  message: string
): void => {
  expect(result.exitCode).toBe(0);
  expect(cursor ? result.errors : result.output).toContain(message);
  if (cursor) {
    expect(result.output).toBe("{}");
  }
};

test.each([
  ["codex", null],
  ["codex", "lint"],
  ["claude", "test:types"],
  ["cursor", null],
  ["cursor", "test:types"],
] as const)(
  "%s handoff hook reports %s failures without fixing files",
  async (host, failingScript) => {
    const temporary = await mkdtemp(path.join(tmpdir(), "chatjs-check-hook-"));
    const untouched = "export  const untouched={answer:0}\n";
    try {
      await writeHookFixture(temporary);
      await writeFile(path.join(temporary, "untouched.ts"), untouched);
      await writeFile(
        path.join(temporary, "package.json"),
        JSON.stringify({
          scripts: {
            lint:
              failingScript === "lint"
                ? "bun -e 'console.error(\"lint failed\"); process.exit(1)'"
                : "bun -e 'console.log(\"lint checked\")'",
            "test:types":
              failingScript === "test:types"
                ? "bun -e 'console.error(\"types failed\"); process.exit(1)'"
                : "bun -e 'console.log(\"types checked\")'",
          },
        })
      );
      const initialize = Bun.spawnSync(["git", "init"], {
        cwd: temporary,
        env: fixtureEnv,
      });
      expect(initialize.exitCode).toBe(0);
      const commit = Bun.spawnSync(
        [
          "git",
          "-c",
          "user.name=Fixture",
          "-c",
          "user.email=fixture@example.test",
          "-c",
          "commit.gpgsign=false",
          "commit",
          "--allow-empty",
          "-m",
          "fixture",
        ],
        { cwd: temporary, env: fixtureEnv }
      );
      expect(commit.exitCode).toBe(0);
      const nested = path.join(temporary, "embedded");
      await mkdir(nested);
      const embedded = Bun.spawnSync(["git", "init"], {
        cwd: nested,
        env: fixtureEnv,
      });
      expect(embedded.exitCode).toBe(0);
      const cursor = host === "cursor";
      const sessionKey = cursor ? "conversation_id" : "session_id";
      const payload = { [sessionKey]: "check-fixture" };
      const retryPayload = cursor
        ? { ...payload, loop_count: 1 }
        : { ...payload, stop_hook_active: true };
      const foreignGitEnv = {
        ...fixtureEnv,
        CURSOR_VERSION: cursor ? "test" : "",
        GIT_DIR: path.join(nested, ".git"),
        GIT_WORK_TREE: nested,
        GIT_INDEX_FILE: path.join(nested, ".git", "index"),
      };
      const started = await runAgentHook(
        temporary,
        "start",
        payload,
        foreignGitEnv
      );
      expect(started.exitCode).toBe(0);
      expect(started.output).toBe(cursor ? '{"continue":true}' : "{}");
      const discussion = await runAgentHook(temporary, "check", payload);
      expect(discussion.output).toBe("{}");
      expect(discussion.errors).toBe("");
      const codingTurn = await runAgentHook(temporary, "start", payload);
      expect(codingTurn.exitCode).toBe(0);
      await writeFile(
        path.join(temporary, "changed.ts"),
        "export const changed = true;\n"
      );
      const steered = await runAgentHook(temporary, "start", payload);
      expect(steered.exitCode).toBe(0);
      const otherSession = await runAgentHook(temporary, "check", {
        [sessionKey]: "different-session",
      });
      expectHookFailure(otherSession, cursor, "no prompt-start snapshot");
      const result = await runAgentHook(
        temporary,
        "check",
        payload,
        foreignGitEnv
      );
      if (failingScript === null) {
        expect(result.exitCode, result.errors).toBe(0);
        expect(result.output).toBe("{}");
      } else {
        expectHookFailure(result, cursor, `bun ${failingScript}`);
      }
      expect(result.errors).toContain(
        failingScript === "lint" ? "lint failed" : "lint checked"
      );
      expect(result.errors).toContain(
        failingScript === "test:types" ? "types failed" : "types checked"
      );
      expect(
        await readFile(path.join(temporary, "untouched.ts"), "utf-8")
      ).toBe(untouched);
      const unchanged = await runAgentHook(temporary, "check", payload);
      if (failingScript === null) {
        expect(unchanged.exitCode).toBe(0);
        expect(unchanged.output).toBe("{}");
        expect(unchanged.errors).toBe("");
      } else {
        expectHookNotice(unchanged, cursor, "previously failed");
      }
      await writeFile(
        path.join(temporary, "changed.ts"),
        "export const changed = false;\n"
      );
      const continued = await runAgentHook(temporary, "check", retryPayload);
      expect(continued.exitCode).toBe(0);
      expect(continued.errors).toContain(
        failingScript === "lint" ? "lint failed" : "lint checked"
      );
      if (failingScript === null) {
        expect(continued.output).toBe("{}");
      } else {
        expectHookNotice(continued, cursor, "Automatic continuation stopped");
      }
      if (failingScript === null) {
        const staged = Bun.spawnSync(["git", "add", "--", "changed.ts"], {
          cwd: temporary,
          env: fixtureEnv,
        });
        expect(staged.exitCode).toBe(0);
        const committed = Bun.spawnSync(
          [
            "git",
            "-c",
            "user.name=Fixture",
            "-c",
            "user.email=fixture@example.test",
            "-c",
            "commit.gpgsign=false",
            "commit",
            "-m",
            "change",
          ],
          { cwd: temporary, env: fixtureEnv }
        );
        expect(committed.exitCode).toBe(0);
        const afterCommit = await runAgentHook(temporary, "check", payload);
        expect(afterCommit.errors).toContain("lint checked");
        await writeFile(
          path.join(temporary, "changed.ts"),
          "export const changed = 3;\n"
        );
        const trackedEdit = await runAgentHook(temporary, "check", payload);
        expect(trackedEdit.errors).toContain("lint checked");
        await rm(path.join(temporary, "changed.ts"));
        const deletion = await runAgentHook(temporary, "check", payload);
        expect(deletion.errors).toContain("lint checked");
      }
      await writeFile(
        path.join(temporary, "external.ts"),
        "export const external = true;\n"
      );
      const nextPrompt = await runAgentHook(temporary, "start", payload);
      expect(nextPrompt.exitCode).toBe(0);
      const nextDiscussion = await runAgentHook(temporary, "check", payload);
      expect(nextDiscussion.output).toBe("{}");
      expect(nextDiscussion.errors).toBe("");

      if (cursor) {
        await runAgentHook(temporary, "start", payload);
        await writeFile(path.join(temporary, "interrupted.ts"), "export {};\n");
        const aborted = await runAgentHook(temporary, "check", {
          ...payload,
          status: "aborted",
        });
        expect(aborted.exitCode).toBe(0);
        expect(aborted.output).toBe("{}");
        expect(aborted.errors).toBe("");
        await runAgentHook(temporary, "start", payload);
        const afterAbort = await runAgentHook(temporary, "check", payload);
        expect(afterAbort.errors).toBe("");
        await runAgentHook(temporary, "start", payload);
        await writeFile(path.join(temporary, "errored.ts"), "export {};\n");
        const errored = await runAgentHook(temporary, "check", {
          ...payload,
          status: "error",
        });
        expect(errored.output).toBe("{}");
        expect(errored.errors).toBe("");
        await runAgentHook(temporary, "start", payload);
        const activePath = path.join(
          temporary,
          ".git",
          "agent-handoff",
          `${createHash("sha256").update("check-fixture").digest("hex")}.active`
        );
        await rm(activePath);
        await mkdir(activePath);
        const failedCleanup = await runAgentHook(temporary, "check", {
          ...payload,
          status: "aborted",
        });
        expectHookNotice(failedCleanup, cursor, "Handoff check could not run");
      }

      await rm(path.join(temporary, ".git", "HEAD"));
      if (cursor) {
        const interruptedCheckout = await runAgentHook(temporary, "check", {
          ...payload,
          status: "error",
        });
        expectHookNotice(
          interruptedCheckout,
          cursor,
          "Handoff check could not run"
        );
      }
      const brokenSnapshot = await runAgentHook(temporary, "check", payload);
      expectHookFailure(brokenSnapshot, cursor, "Handoff check could not run");
      const brokenRetry = await runAgentHook(temporary, "check", retryPayload);
      expectHookNotice(brokenRetry, cursor, "Handoff check could not run");
    } finally {
      await rm(temporary, { force: true, recursive: true });
    }
  },
  testDeadlineMs
);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

test.each(["oxlint.config.ts", "apps/chat/oxlint.config.ts"])(
  "%s rejects unused suppressions but retains necessary ones",
  async (source) => {
    const temporary = await mkdtemp(
      path.join(tmpdir(), "chatjs-unused-disable-")
    );
    try {
      await writeConfig(temporary, source);
      await writeFile(
        path.join(temporary, "stale.ts"),
        "// oxlint-disable-next-line no-debugger\nexport const value = 1;\n"
      );
      await writeFile(
        path.join(temporary, "necessary.ts"),
        "// oxlint-disable-next-line no-debugger\ndebugger;\n"
      );
      const flags =
        source === "oxlint.config.ts"
          ? []
          : ["--report-unused-disable-directives-severity", "error"];
      const stale = await runNative(temporary, "oxlint", [
        "stale.ts",
        ...flags,
      ]);
      expect(stale.exitCode).toBe(1);
      expect(stale.output).toContain("Unused");
      const necessary = await runNative(temporary, "oxlint", [
        "necessary.ts",
        ...flags,
      ]);
      expect(necessary.exitCode, necessary.output).toBe(0);
    } finally {
      await rm(temporary, { force: true, recursive: true });
    }
  },
  testDeadlineMs
);

test.each([
  "oxlint.config.ts",
  "apps/chat/oxlint.config.ts",
  "packages/web/starter/oxlint.standalone.ts",
])(
  "%s recognizes browser globals when checking dynamic code execution",
  async (source) => {
    const temporary = await mkdtemp(path.join(tmpdir(), "chatjs-lint-env-"));
    try {
      await writeConfig(temporary, source);
      await writeFile(
        path.join(temporary, "browser.ts"),
        'window.eval("1");\nsetTimeout("1", 1000);\n'
      );
      const lint = await runNative(temporary, "oxlint", [
        "browser.ts",
        "--format",
        "unix",
      ]);
      expect(lint.exitCode).toBe(1);
      expect(lint.output).toContain("[Error/eslint(no-eval)]");
      expect(lint.output).toContain("[Error/eslint(no-implied-eval)]");
    } finally {
      await rm(temporary, { force: true, recursive: true });
    }
  },
  testDeadlineMs
);

test(
  "typed JavaScript catches unsafe JSON assignments",
  async () => {
    const temporary = await mkdtemp(path.join(tmpdir(), "chatjs-lint-js-"));
    try {
      await symlink(
        path.join(root, "node_modules"),
        path.join(temporary, "node_modules")
      );
      await writeConfig(temporary, "oxlint.config.ts");
      await writeFile(
        path.join(temporary, "tsconfig.json"),
        JSON.stringify({
          compilerOptions: {
            allowJs: true,
            checkJs: true,
            noEmit: true,
            strict: true,
          },
          include: ["*.mjs"],
        })
      );
      await writeFile(
        path.join(temporary, "payload.mjs"),
        'export const payload = JSON.parse("{}");\n'
      );
      const lint = await runNative(temporary, "oxlint", [
        "--type-aware",
        "--format",
        "unix",
        "payload.mjs",
      ]);
      expect(lint.exitCode).toBe(1);
      expect(lint.output).toContain("[Error/typescript(no-unsafe-assignment)]");
    } finally {
      await rm(temporary, { force: true, recursive: true });
    }
  },
  testDeadlineMs
);

test(
  "Playwright rules distinguish Chat browser and database tests",
  async () => {
    const temporary = await mkdtemp(path.join(tmpdir(), "chatjs-playwright-"));
    const config = "oxlint.playwright.config.mts";
    try {
      await symlink(
        path.join(root, "node_modules"),
        path.join(temporary, "node_modules")
      );
      await writeFile(
        path.join(temporary, config),
        await readFile(path.join(root, config))
      );
      const tests = path.join(temporary, "apps/chat/tests");
      await mkdir(tests, { recursive: true });
      const focusedTest = 'test.only("sample", () => {});\n';
      await writeFile(
        path.join(tests, "browser.e2e.ts"),
        `import { test } from "@playwright/test";\n${focusedTest}`
      );
      await writeFile(
        path.join(tests, "database.e2e.ts"),
        `import { test } from "vitest";\n${focusedTest}`
      );
      const lint = await runNative(temporary, "oxlint", [
        "-c",
        config,
        "apps",
        "--format",
        "unix",
      ]);
      expect(lint.exitCode).toBe(1);
      expect(lint.output).toContain("browser.e2e.ts:");
      expect(lint.output).toContain("playwright(no-focused-test)");
      expect(lint.output).not.toContain("database.e2e.ts:");
    } finally {
      await rm(temporary, { force: true, recursive: true });
    }
  },
  testDeadlineMs
);

const readEffectiveConfig = async (temporary: string, filename: string) => {
  const { output, exitCode } = await runNative(temporary, "oxlint", [
    "-c",
    path.join(temporary, filename),
    "--print-config",
  ]);
  expect(exitCode).toBe(0);
  const parsed: unknown = JSON.parse(output);
  if (!isRecord(parsed) || !Array.isArray(parsed.overrides)) {
    throw new TypeError("Native configuration must contain overrides");
  }
  const overrides: unknown[] = parsed.overrides;
  return { overrides, rules: parsed.rules };
};

test.each(["oxlint.config.ts", "apps/chat/oxlint.config.ts"])(
  "%s retains Ultracite preset defaults",
  async (source) => {
    const temporary = await mkdtemp(path.join(tmpdir(), "chatjs-lint-policy-"));
    try {
      const presets = presetNames.map((name) =>
        JSON.stringify(import.meta.resolve(`ultracite/oxlint/${name}`))
      );
      const imports = presets.map(
        (specifier, index) => `import preset${index} from ${specifier};`
      );
      const bindings = presets.map((_, index) => `preset${index}`);
      await writeFile(
        path.join(temporary, "reference.config.ts"),
        `${imports.join("\n")}\nexport default { extends: [${bindings.join(", ")}], options: { typeAware: false } };\n`
      );
      const reference = await readEffectiveConfig(
        temporary,
        "reference.config.ts"
      );
      await writeConfig(temporary, source);
      const actual = await readEffectiveConfig(temporary, "oxlint.config.ts");
      expect(actual.rules, source).toEqual(reference.rules);
      expect(actual.overrides.slice(0, -1)).toEqual(reference.overrides);
      expect(actual.overrides.at(-1)).toMatchObject({
        files:
          source === "oxlint.config.ts"
            ? [
                "packages/registry/src/tools/deep-research/src/agent/tools/deepResearch.ts",
                ...boardToolFiles.map((file) => `apps/board/${file}`),
              ]
            : toolFiles.slice(0, -1),
        rules: { "unicorn/filename-case": "allow" },
      });
    } finally {
      await rm(temporary, { force: true, recursive: true });
    }
  },
  testDeadlineMs
);

test.each(["", "apps/chat/"])(
  "%s configs exclude installed and generated files but check authored code",
  async (sourcePrefix) => {
    const temporary = await mkdtemp(
      path.join(tmpdir(), "chatjs-lint-excludes-")
    );
    const fixturePrefix = sourcePrefix === "" ? "apps/chat/" : "";
    const ignored = [
      "components/ui/button.ts",
      "components/ai-elements/message.ts",
      "components/ui/nested/installed.ts",
      "components/ai-elements/nested/installed.ts",
      "chatjs/generated/installed.ts",
      "chatjs/generated/installed-routers.ts",
      "chatjs/generated/installed-uploads.ts",
      "chatjs/generated/installed-layout.ts",
      "chatjs/generated/installed-instrumentation.ts",
      "chatjs/generated/tools.ts",
      "chatjs/generated/ui.ts",
      "chatjs/generated/providers.ts",
      "chatjs/generated/code-executor.ts",
      "chatjs/generated/workflow-types.ts",
      "chatjs/generated/tool-availability.ts",
      "chatjs/generated/document-ui.ts",
      "chatjs/generated/document-run.ts",
      "chatjs/generated/installed-tools.ts",
      "chatjs/generated/composer-tools.ts",
      "chatjs/plugins/composer-icons.generated.ts",
      "next-env.d.ts",
      ".next/types/routes.ts",
      ".eve/worker.ts",
    ];
    const checked = [
      "components/authored.ts",
      ...(sourcePrefix === ""
        ? ["../board/app/page.tsx", "../board/agent/tools/other_tool.ts"]
        : []),
      "components/ui/extra/wrapper.ts",
      "components/ai-elements/extra/mcp-tool-header.ts",
      "components/ui/extra/nested/wrapper.ts",
      "components/ai-elements/extra/nested/wrapper.ts",
      "components/ui/button.test.ts",
      "components/ai-elements/message.spec.ts",
      "components/ui/nested/button.spec.ts",
      "components/ai-elements/nested/message.test.ts",
      "components/ui/__tests__/fixture.ts",
      "components/ai-elements/nested/__tests__/fixture.ts",
      "chatjs/plugins/mcp/component.ts",
      "composition/custom/custom-tools.ts",
      "composition/custom/custom-ui.ts",
      "chatjs/tools/attach-workspace-file/tool.ts",
      "scripts/generate-models.ts",
    ];
    const malformed = "debugger;export  const chosen={answer:42}\n";
    try {
      await writeConfig(temporary, `${sourcePrefix}oxlint.config.ts`);
      await writeFile(
        path.join(temporary, "oxfmt.config.ts"),
        `import config from ${JSON.stringify(path.join(root, sourcePrefix, "oxfmt.config.ts"))};\nexport default config;\n`
      );
      await Promise.all(
        [...ignored, ...checked].map(async (file) => {
          const target = path.join(temporary, fixturePrefix, file);
          await mkdir(path.dirname(target), { recursive: true });
          await writeFile(target, malformed);
        })
      );
      const lint = await runNative(temporary, "oxlint", [
        ".",
        "--format",
        "unix",
      ]);
      expect(lint.exitCode).toBe(1);
      for (const file of ignored) {
        expect(lint.output).not.toContain(`${file}:`);
      }
      for (const file of checked) {
        expect(lint.output).toContain(
          `${path.normalize(path.join(fixturePrefix, file))}:`
        );
      }
      const format = await runNative(temporary, "oxfmt", ["--write", "."]);
      expect(format.exitCode).toBe(0);
      const contents = await Promise.all(
        [...ignored, ...checked].map(
          async (file) =>
            await readFile(path.join(temporary, fixturePrefix, file), "utf-8")
        )
      );
      expect(contents.slice(0, ignored.length)).toEqual(
        ignored.map(() => malformed)
      );
      for (const content of contents.slice(ignored.length)) {
        expect(content).not.toBe(malformed);
      }
    } finally {
      await rm(temporary, { force: true, recursive: true });
    }
  },
  testDeadlineMs
);

test(
  "standalone filename exceptions cover only EVE's established tool IDs",
  async () => {
    const temporary = await mkdtemp(
      path.join(tmpdir(), "chatjs-tool-filenames-")
    );
    try {
      const unexpected = path.join(temporary, "otherTool.ts");
      await writeFile(unexpected, 'export const chosen = "chosen";\n');
      const app = path.join(root, "apps/chat");
      const { output, exitCode } = await runNative(app, "oxlint", [
        "-c",
        path.join(app, "oxlint.config.ts"),
        ...toolFiles.slice(0, -1).map((file) => path.join(app, file)),
        unexpected,
        "--format",
        "unix",
      ]);
      expect(exitCode).toBe(1);
      const diagnostics = output
        .split("\n")
        .filter((line) => line.includes("[Error/unicorn(filename-case)]"));
      expect(diagnostics).toHaveLength(1);
      expect(diagnostics[0]).toContain("otherTool.ts:");
    } finally {
      await rm(temporary, { force: true, recursive: true });
    }
  },
  testDeadlineMs
);

test.each(["oxfmt.config.ts", "apps/chat/oxfmt.config.ts"])(
  "%s preserves import order and checks formatting",
  async (source) => {
    const temporary = await mkdtemp(
      path.join(tmpdir(), "chatjs-formatter-policy-")
    );
    try {
      const config = path.join(temporary, "oxfmt.config.ts");
      const compliant = path.join(temporary, "compliant.ts");
      const malformed = path.join(temporary, "malformed.ts");
      await writeFile(
        config,
        `import config from ${JSON.stringify(path.join(root, source))};\nexport default config;\n`
      );
      await writeFile(compliant, compliantImports);
      await writeFile(malformed, "export  const chosen={answer:42}\n");
      const check = await runNative(temporary, "oxfmt", [
        "-c",
        config,
        "--check",
        malformed,
      ]);
      expect(check.exitCode, source).toBe(1);
      const formatted = await runNative(temporary, "oxfmt", [
        "-c",
        config,
        "--write",
        compliant,
        malformed,
      ]);
      expect(formatted.exitCode, source).toBe(0);
      expect(await readFile(compliant, "utf-8"), source).toBe(compliantImports);
      expect(await readFile(malformed, "utf-8"), source).toBe(
        "export const chosen = { answer: 42 };\n"
      );
      const rechecked = await runNative(temporary, "oxfmt", [
        "-c",
        config,
        "--check",
        compliant,
        malformed,
      ]);
      expect(rechecked.exitCode, source).toBe(0);
    } finally {
      await rm(temporary, { force: true, recursive: true });
    }
  },
  testDeadlineMs
);
