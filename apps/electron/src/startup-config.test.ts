import { createHash } from "node:crypto";
import { beforeAll, expect, mock, test } from "bun:test";
import path from "node:path";
import { Script } from "node:vm";

const branding = {
  appName: "Chat",
  appPrefix: "chatjs",
  appUrl: "https://chat.example.test",
  auth: {
    callbackPath: "/electron/callback",
    clientId: "chatjs-desktop",
    cookiePrefix: "chatjs",
  },
};
const devUrl = "http://localhost:3000";
const overrideUrl = "https://override.example.test";
let startup: Script;
let config: Script;

beforeAll(async () => {
  const result = await Bun.build({
    entrypoints: [
      path.join(import.meta.dir, "lib/auth-client.ts"),
      path.join(import.meta.dir, "config.ts"),
    ],
    external: [
      "@better-auth/electron/client",
      "@better-auth/electron/storage",
      "better-auth/client",
      "electron",
    ],
    plugins: [
      {
        name: "startup-test-branding",
        setup(build) {
          build.onResolve(
            { filter: /^\.\.\/branding\.json$/u },
            ({ path: request }) => ({ external: true, path: request })
          );
        },
      },
    ],
    format: "cjs",
    target: "node",
  });
  expect(result.success).toBe(true);
  startup = new Script(await result.outputs[0].text());
  config = new Script(await result.outputs[1].text());
});

const runStartup = ({
  isPackaged,
  nodeEnv,
  configuredUrl,
  encryption = true,
  backend = "unknown",
  platform = "darwin",
  profileName,
  customUserData,
}: Readonly<{
  isPackaged: boolean;
  nodeEnv?: string;
  configuredUrl?: string;
  encryption?: boolean;
  backend?: string;
  platform?: string;
  profileName?: string;
  customUserData?: string;
}>) => {
  const appData = path.resolve("fixture-app-data");
  let userData = customUserData ?? path.join(appData, branding.appName);
  const mkdirSync = mock(() => {});
  const setPath = mock((_key: string, value: string) => {
    userData = value;
  });
  const app = {
    commandLine: {
      hasSwitch: (name: string) =>
        name === "user-data-dir" && customUserData !== undefined,
    },
    isPackaged,
    getPath: (key: string) => (key === "appData" ? appData : userData),
    setPath,
  };
  const stored = new Map<string, unknown>();
  const protectedStorage = {
    getItem: mock((key: string) => stored.get(key) ?? null),
    setItem: mock((key: string, value: unknown) => stored.set(key, value)),
  };
  let storagePath: string | undefined;
  const storage = mock(() => {
    storagePath = userData;
    return protectedStorage;
  });
  const safeStorage = {
    isEncryptionAvailable: mock(() => encryption),
    getSelectedStorageBackend: mock(() => backend),
  };
  const createAuthClient = mock(
    (_options: Readonly<{ baseURL: string }>) => ({})
  );
  const electronClient = mock(
    (
      options: Readonly<{
        signInURL: string;
        storage: Readonly<{
          getItem: (key: string) => unknown;
          setItem: (key: string, value: unknown) => void;
        }>;
      }>
    ) => options
  );
  const modules = new Map<string, unknown>([
    ["node:crypto", { createHash }],
    ["../branding.json", { ...branding, profileName }],
    ["node:fs", { mkdirSync }],
    ["node:path", path],
    ["better-auth/client", { createAuthClient }],
    ["@better-auth/electron/client", { electronClient }],
    ["@better-auth/electron/storage", { storage }],
    ["electron", { app, safeStorage }],
  ]);

  const missing = (_signedIn?: boolean): boolean => {
    throw new Error(`Missing session helper on ${platform}`);
  };
  const runtime = {
    exports: { canRestoreSession: missing, rememberSession: missing },
  };
  startup.runInNewContext({
    module: runtime,
    process: {
      platform,
      env: { ELECTRON_APP_URL: configuredUrl, NODE_ENV: nodeEnv },
    },
    require: (request: string) => {
      if (!modules.has(request)) {
        throw new Error(`Unexpected startup dependency: ${request}`);
      }
      return modules.get(request);
    },
  });

  return {
    createAuthClient,
    electronClient,
    protectedStorage,
    storage,
    safeStorage,
    runtime,
    appData,
    mkdirSync,
    setPath,
    storagePath,
  };
};

test("renamed packaged app reuses its configured profile before auth storage opens", () => {
  const result = runStartup({ isPackaged: true, profileName: "ChatJS" });
  const legacy = path.join(result.appData, "ChatJS");
  expect(result.mkdirSync).toHaveBeenCalledWith(legacy, { recursive: true });
  expect(result.setPath).toHaveBeenCalledWith("userData", legacy);
  expect(result.storagePath).toBe(legacy);
});

test("a configured profile leaves an explicit user-data directory alone", () => {
  const customUserData = path.resolve("isolated-profile");
  const result = runStartup({
    isPackaged: true,
    profileName: "ChatJS",
    customUserData,
  });
  expect(result.setPath).not.toHaveBeenCalled();
  expect(result.storagePath).toBe(customUserData);
});

test.each([
  {
    name: "packaged launch without NODE_ENV uses the branded host",
    isPackaged: true,
    nodeEnv: undefined,
    configuredUrl: undefined,
    expectedUrl: branding.appUrl,
  },
  {
    name: "packaged launch with an empty override uses the branded host",
    isPackaged: true,
    nodeEnv: "development",
    configuredUrl: "",
    expectedUrl: branding.appUrl,
  },
  {
    name: "unpackaged launch with production NODE_ENV uses localhost",
    isPackaged: false,
    nodeEnv: "production",
    configuredUrl: undefined,
    expectedUrl: devUrl,
  },
  {
    name: "packaged launch ignores the developer URL override",
    isPackaged: true,
    nodeEnv: "development",
    configuredUrl: overrideUrl,
    expectedUrl: branding.appUrl,
  },
  {
    name: "unpackaged launch honors the configured URL",
    isPackaged: false,
    nodeEnv: "production",
    configuredUrl: overrideUrl,
    expectedUrl: overrideUrl,
  },
])("$name", ({ isPackaged, nodeEnv, configuredUrl, expectedUrl }) => {
  const {
    createAuthClient,
    electronClient,
    storage,
    safeStorage,
    protectedStorage,
  } = runStartup({
    isPackaged,
    nodeEnv,
    configuredUrl,
  });
  const [[{ baseURL }]] = createAuthClient.mock.calls;
  const [[plugin]] = electronClient.mock.calls;
  expect(baseURL).toBe(expectedUrl);
  expect(plugin.signInURL).toBe(`${expectedUrl}/device-login`);
  expect(safeStorage.isEncryptionAvailable()).toBe(isPackaged);
  if (isPackaged) {
    expect(storage).toHaveBeenCalledTimes(1);
    expect(storage).toHaveBeenCalledWith({
      configName: `session-${createHash("sha256").update(expectedUrl).digest("hex")}`,
    });
    plugin.storage.setItem("session", "encrypted");
    expect(protectedStorage.setItem).toHaveBeenCalledWith(
      "session",
      "encrypted"
    );
    expect(safeStorage.getSelectedStorageBackend).not.toHaveBeenCalled();
  } else {
    expect(storage).not.toHaveBeenCalled();
    expect(plugin.storage.getItem("session")).toBeNull();
    plugin.storage.setItem("session", "local-session");
    expect(plugin.storage.getItem("session")).toBe("local-session");
  }
});

test.each([
  {
    platform: "linux",
    backend: "basic_text",
    encryption: true,
    persistent: false,
  },
  {
    platform: "linux",
    backend: "unknown",
    encryption: true,
    persistent: false,
  },
  {
    platform: "linux",
    backend: "gnome_libsecret",
    encryption: true,
    persistent: true,
  },
  {
    platform: "linux",
    backend: "kwallet6",
    encryption: true,
    persistent: true,
  },
  {
    platform: "linux",
    backend: "gnome_libsecret",
    encryption: false,
    persistent: false,
  },
  {
    platform: "win32",
    backend: "unknown",
    encryption: false,
    persistent: false,
  },
])(
  "packaged $platform $backend encryption=$encryption keeps credentials on disk=$persistent",
  ({ platform, backend, encryption, persistent }) => {
    const { electronClient, protectedStorage, safeStorage, runtime } =
      runStartup({ platform, backend, encryption, isPackaged: true });
    const [[plugin]] = electronClient.mock.calls;
    const { canRestoreSession, rememberSession } = runtime.exports;
    expect(canRestoreSession()).toBe(false);
    expect(safeStorage.isEncryptionAvailable).not.toHaveBeenCalled();
    protectedStorage.setItem("session", "prior");
    expect(plugin.storage.getItem("session")).toBe(persistent ? "prior" : null);
    plugin.storage.setItem("session", "current");
    rememberSession(true);
    expect(canRestoreSession()).toBe(persistent);
    expect(plugin.storage.getItem("session")).toBe("current");
    expect(protectedStorage.getItem("session")).toBe(
      persistent ? "current" : "prior"
    );
    rememberSession(false);
    expect(canRestoreSession()).toBe(false);
  }
);

test.each([
  { platform: "darwin", isPackaged: true, allowed: true },
  { platform: "win32", isPackaged: true, allowed: true },
  { platform: "linux", isPackaged: true, allowed: false },
  { platform: "win32", isPackaged: false, allowed: false },
])(
  "updater checks for $platform packaged=$isPackaged require an explicit release feed",
  ({ platform, isPackaged, allowed }) => {
    const configured = (updateRepository?: string) => {
      const loaded: { exports: Record<string, unknown> } = { exports: {} };
      config.runInNewContext({
        module: loaded,
        process: {
          platform,
          env: { DESKTOP_UPDATE_REPOSITORY: "evil/launch-override" },
        },
        require: (id: string) => {
          if (id === "electron") {
            return { app: { isPackaged } };
          }
          if (id === "node:path") {
            return path;
          }
          if (id === "node:fs") {
            return { mkdirSync: () => {} };
          }
          return { ...branding, updateRepository };
        },
      });
      return loaded.exports.UPDATE_REPOSITORY;
    };
    expect(configured()).toBeUndefined();
    expect(configured("team/board")).toBe(allowed ? "team/board" : undefined);
  }
);
