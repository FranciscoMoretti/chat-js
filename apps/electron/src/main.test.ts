import { beforeAll, expect, mock, test } from "bun:test";
import { EventEmitter } from "node:events";
import { createRequire } from "node:module";
import path from "node:path";
import { setImmediate } from "node:timers/promises";
import { Script } from "node:vm";

const nodeRequire = createRequire(import.meta.url);
const executable = String.raw`C:\Apps\My App\app-1.2.3\My App.exe`;
let entryPoint: Script;

beforeAll(async () => {
  const result = await Bun.build({
    entrypoints: [path.join(import.meta.dir, "main.ts")],
    external: ["electron"],
    format: "cjs",
    plugins: [
      {
        name: "observe-application-startup",
        setup(build) {
          build.onResolve(
            { filter: /^\.\.\/branding\.json$/u },
            ({ path: request }) => ({ external: true, path: request })
          );
          build.onLoad({ filter: /[/\\]application\.ts$/u }, () => ({
            contents: "globalThis.startApplication();",
            loader: "js",
          }));
        },
      },
    ],
    target: "node",
  });
  expect(result.success).toBe(true);
  entryPoint = new Script(await result.outputs[0].text());
});

const launch = async (
  platform: NodeJS.Platform,
  args: readonly string[],
  spawnError?: Error
) => {
  // ChildProcess exposes EventEmitter's API, which the startup handler uses.
  // oxlint-disable-next-line unicorn/prefer-event-target
  const updater = new EventEmitter();
  const quit = mock(() => {});
  const logError = mock(() => {});
  const setName = mock(() => {});
  const setPath = mock(() => {});
  const mkdirSync = mock(() => {});
  const startApplication = mock(() => {});
  const spawn = mock(() => {
    if (spawnError) {
      throw spawnError;
    }
    return updater;
  });

  entryPoint.runInNewContext({
    Buffer,
    console: { ...console, error: logError },
    module: { exports: {} },
    process: {
      argv: [executable, ...args],
      env: {},
      execPath: executable,
      platform,
      versions: process.versions,
    },
    require(id: string): unknown {
      switch (id) {
        case "electron": {
          return {
            app: {
              commandLine: {
                hasSwitch: (key: string) => args.includes(`--${key}`),
              },
              getPath: () => "app-data",
              isPackaged: true,
              quit,
              setName,
              setPath,
            },
          };
        }
        case "../branding.json": {
          return {
            appName: "Chat",
            appPrefix: "chatjs",
            auth: {},
            profileName: "ChatJS",
          };
        }
        case "node:fs": {
          return { mkdirSync };
        }
        case "node:child_process": {
          return { spawn };
        }
        case "node:path": {
          return platform === "win32" ? path.win32 : path.posix;
        }
        default: {
          return nodeRequire(id);
        }
      }
    },
    startApplication,
  });
  // Let the bundled application's dynamic import finish.
  await setImmediate();
  return {
    logError,
    quit,
    spawn,
    startApplication,
    updater,
    setName,
    setPath,
    mkdirSync,
  };
};

test.each(["darwin", "linux", "win32"] as const)(
  "%s keeps the existing profile before starting the application",
  async (platform) => {
    const { setName, setPath, mkdirSync, startApplication } = await launch(
      platform,
      []
    );
    const paths = platform === "win32" ? path.win32 : path.posix;
    const profile = paths.join("app-data", "ChatJS");
    expect(mkdirSync).toHaveBeenCalledWith(profile, { recursive: true });
    expect(setPath).toHaveBeenCalledWith("userData", profile);
    expect(setPath.mock.invocationCallOrder[0]).toBeLessThan(
      startApplication.mock.invocationCallOrder[0]
    );
    if (platform === "win32") {
      expect(setName).not.toHaveBeenCalled();
    } else {
      expect(setName).toHaveBeenCalledWith("ChatJS");
      expect(setName.mock.invocationCallOrder[0]).toBeLessThan(
        startApplication.mock.invocationCallOrder[0]
      );
    }
  }
);

test("profile migration respects an explicit user-data directory", async () => {
  const { setPath, mkdirSync } = await launch("darwin", [
    "--user-data-dir",
    "/tmp/isolated",
  ]);
  expect(setPath).not.toHaveBeenCalled();
  expect(mkdirSync).not.toHaveBeenCalled();
});

test.each(["--squirrel-install", "--squirrel-updated", "--squirrel-uninstall"])(
  "%s completes shortcut work before quitting, without starting the app",
  async (event) => {
    const { quit, spawn, startApplication, updater, setPath } = await launch(
      "win32",
      [event, "1.2.3"]
    );
    expect(setPath).not.toHaveBeenCalled();
    const operation =
      event === "--squirrel-uninstall" ? "removeShortcut" : "createShortcut";
    expect(spawn).toHaveBeenCalledWith(
      String.raw`C:\Apps\My App\Update.exe`,
      [`--${operation}=My App.exe`],
      { detached: true, stdio: "ignore" }
    );
    expect(quit).not.toHaveBeenCalled();
    expect(startApplication).not.toHaveBeenCalled();
    updater.emit("close", 0);
    expect(quit).toHaveBeenCalledTimes(1);
    expect(startApplication).not.toHaveBeenCalled();
  }
);

test.each(["ENOENT", "EACCES"])(
  "%s from Update.exe is reported and quits cleanly",
  async (code) => {
    const { logError, quit, startApplication, updater } = await launch(
      "win32",
      ["--squirrel-install"]
    );
    updater.emit("error", Object.assign(new Error(code), { code }));
    updater.emit("close", -1);
    expect(logError).toHaveBeenCalledTimes(1);
    expect(quit).toHaveBeenCalledTimes(1);
    expect(startApplication).not.toHaveBeenCalled();
  }
);

test("a synchronous updater launch failure quits without starting the app", async () => {
  const { logError, quit, startApplication } = await launch(
    "win32",
    ["--squirrel-install"],
    new Error("Updater launch failed")
  );
  expect(logError).toHaveBeenCalledTimes(1);
  expect(quit).toHaveBeenCalledTimes(1);
  expect(startApplication).not.toHaveBeenCalled();
});

test("an unsuccessful shortcut update is reported before quitting", async () => {
  const { logError, quit, startApplication, updater } = await launch("win32", [
    "--squirrel-updated",
  ]);
  updater.emit("close", 1);
  expect(logError).toHaveBeenCalledTimes(1);
  expect(quit).toHaveBeenCalledTimes(1);
  expect(startApplication).not.toHaveBeenCalled();
});

test("obsolete installs quit without shortcut work or normal startup", async () => {
  const { quit, spawn, startApplication } = await launch("win32", [
    "--squirrel-obsolete",
    "1.2.3",
  ]);
  expect(quit).toHaveBeenCalledTimes(1);
  expect(spawn).not.toHaveBeenCalled();
  expect(startApplication).not.toHaveBeenCalled();
});

test.each([
  { name: "ordinary launch", args: [] },
  { name: "first launch after install", args: ["--squirrel-firstrun"] },
  { name: "auth callback", args: ["chatjs://auth/callback"] },
])("$name starts the Windows app", async ({ args }) => {
  const { quit, spawn, startApplication } = await launch("win32", args);
  expect(startApplication).toHaveBeenCalledTimes(1);
  expect(quit).not.toHaveBeenCalled();
  expect(spawn).not.toHaveBeenCalled();
});

test.each(["darwin", "linux"] as const)(
  "%s ignores Windows installer arguments",
  async (platform) => {
    const { quit, spawn, startApplication } = await launch(platform, [
      "--squirrel-install",
    ]);
    expect(startApplication).toHaveBeenCalledTimes(1);
    expect(quit).not.toHaveBeenCalled();
    expect(spawn).not.toHaveBeenCalled();
  }
);
