import { afterEach, expect, it, vi } from "vitest";
import { fileURLToPath } from "node:url";

const spawn = vi.hoisted(() => vi.fn());
vi.mock("dotenv", () => ({ config: vi.fn() }));
vi.mock("node:child_process", () => ({ spawnSync: spawn }));

const originalArgs = process.argv;
const check = ["--import", "tsx", "scripts/check-workflow-backend.ts"];
const compile = [
  fileURLToPath(new URL("bin/eve.js", import.meta.resolve("eve/package.json"))),
  "build",
];

afterEach(() => {
  process.argv = originalArgs;
  vi.unstubAllEnvs();
  vi.resetModules();
  spawn.mockReset();
});

it.each([
  {
    target: "Vercel Next host",
    vercel: "1",
    args: ["--next-host"],
    commands: [check],
  },
  {
    target: "explicit Vercel worker",
    vercel: "1",
    args: [],
    commands: [check, compile],
  },
  {
    target: "self-hosted Next app",
    vercel: undefined,
    args: ["--next-host"],
    commands: [check, compile],
  },
])(
  "runs the required build steps for the $target",
  async ({ vercel, args, commands }) => {
    vi.stubEnv("VERCEL", vercel);
    process.argv = ["node", "build-eve.ts", ...args];
    spawn.mockReturnValue({ status: 0 });
    await import("./build-eve");
    expect(spawn.mock.calls).toEqual(
      commands.map((command) => [
        process.execPath,
        command,
        command === compile
          ? { stdio: "inherit", cwd: "." }
          : { stdio: "inherit" },
      ])
    );
  }
);

it("stops before compiling when backend validation fails", async () => {
  process.argv = ["node", "build-eve.ts"];
  spawn.mockReturnValue({ status: 1 });
  await expect(import("./build-eve")).rejects.toThrow(
    "backend compatibility check failed"
  );
  expect(spawn.mock.calls).toEqual([
    [process.execPath, check, { stdio: "inherit" }],
  ]);
});
