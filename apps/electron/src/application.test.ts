import { beforeAll, expect, mock, test } from "bun:test";
import { EventEmitter, once } from "node:events";
import { createRequire } from "node:module";
import path from "node:path";
import { setImmediate } from "node:timers/promises";
import { Script } from "node:vm";

const nodeRequire = createRequire(import.meta.url);
const appUrl = "https://chat.example.test";
const token = "signed=token";
const cookieName = "__Secure-chatjs-dev-123.session_token";
const user = { id: "test-user" };
let application: Script;

beforeAll(async () => {
  const result = await Bun.build({
    entrypoints: [path.join(import.meta.dir, "application.ts")],
    external: ["electron", "update-electron-app"],
    plugins: [
      {
        name: "application-test-dependencies",
        setup(build) {
          build.onResolve(
            { filter: /^\.\/(?:config|lib\/auth-client)$/u },
            ({ path: request }) => ({
              external: true,
              path: request,
            })
          );
        },
      },
    ],
    format: "cjs",
    target: "node",
  });
  expect(result.success).toBe(true);
  application = new Script(await result.outputs[0].text());
});

const launch = async (argv: string[] = [], restore = false) => {
  // Electron emitters use EventEmitter's API.
  // oxlint-disable-next-line unicorn/prefer-event-target
  const app = Object.assign(new EventEmitter(), {
    getAppPath: () => import.meta.dir,
    requestSingleInstanceLock: () => true,
    setAsDefaultProtocolClient: () => true,
    setName: mock(() => {}),
    whenReady: async () => {},
  });
  const frame = { origin: appUrl, url: appUrl };
  const cookies = {
    // oxlint-disable-next-line typescript/promise-function-async -- The mock returns an already resolved promise.
    get: mock(() => Promise.resolve([])),
    set: mock(async (_cookie: Electron.CookiesSetDetails) => {}),
  };
  // oxlint-disable-next-line unicorn/prefer-event-target
  const contents = Object.assign(new EventEmitter(), {
    executeJavaScript: mock(async (_script: string) => {}),
    isLoadingMainFrame: mock(() => false),
    mainFrame: frame,
    openDevTools: () => {},
    reloadIgnoringCache: mock(() => {}),
    send: () => {},
    // oxlint-disable-next-line unicorn/prefer-event-target -- Electron sessions use event emitters.
    session: Object.assign(new EventEmitter(), { cookies }),
    setWindowOpenHandler: mock(
      (
        _handler: (details: { readonly url: string }) => { action: string }
      ) => {}
    ),
  });
  // oxlint-disable-next-line unicorn/prefer-event-target
  const win = Object.assign(new EventEmitter(), {
    focus: mock(() => {}),
    hide: mock(() => {}),
    isDestroyed: () => false,
    isMinimized: mock(() => false),
    loadURL: mock(async (_url: string) => {}),
    removeMenu: () => {},
    restore: mock(() => {}),
    show: mock(() => {}),
    webContents: contents,
  });
  const authClient = {
    authenticate: mock(
      async (_options: {
        token: string;
        fetchOptions: { signal: AbortSignal };
      }): Promise<{ error: { status: number } | null }> =>
        await Promise.resolve({ error: null })
    ),
    getCookie: () => `${cookieName}=${token}; chatjs.state=state`,
    getSession: mock(
      // oxlint-disable-next-line typescript/promise-function-async -- The mock returns an already resolved promise.
      (_options?: { fetchOptions: { signal: AbortSignal } }) =>
        Promise.resolve({ data: { user } })
    ),
    requestAuth: mock(async () => {}),
    setupMain: mock(() => {}),
    signOut: mock(async () => {}),
  };
  type Invoke = (event: unknown, options?: unknown) => unknown;
  const handlers = new Map<string, Invoke>();
  const openExternal = mock(async (_url: string) => {});
  const setToolTip = mock(() => {});
  const electron = {
    app,
    // oxlint-disable-next-line eslint/prefer-arrow-callback -- Electron calls the mock with new.
    BrowserWindow: mock(function BrowserWindow() {
      return win;
    }),
    ipcMain: {
      handle(channel: string, handler: Invoke) {
        handlers.set(channel, handler);
      },
    },
    Menu: { buildFromTemplate: () => ({}) },
    nativeImage: { createFromPath: () => ({ resize: () => ({}) }) },
    shell: { openExternal },
    // oxlint-disable-next-line eslint/prefer-arrow-callback -- Electron calls the mock with new.
    Tray: mock(function Tray() {
      return { on() {}, setContextMenu() {}, setToolTip };
    }),
  };
  const abort = new AbortController();
  const startDeadline = mock(() => abort.signal);
  const timers: (() => void)[] = [];
  application.runInNewContext({
    AbortSignal: { timeout: startDeadline },
    console,
    module: { exports: {} },
    performance,
    process: { argv, env: {}, platform: "win32" },
    require(id: string): unknown {
      switch (id) {
        case "electron": {
          return electron;
        }
        case "./config": {
          return {
            APP_NAME: "Test Chat",
            APP_SCHEME: "chatjs",
            APP_URL: appUrl,
            ELECTRON_AUTH_CALLBACK_PATH: "/auth/callback",
            ELECTRON_AUTH_COOKIE_PREFIX: "chatjs",
          };
        }
        case "./lib/auth-client": {
          return {
            electronAuthClient: authClient,
            canRestoreSession: () => restore,
            rememberSession: mock(() => {}),
          };
        }
        default: {
          return nodeRequire(id);
        }
      }
    },
    // oxlint-disable-next-line promise/prefer-await-to-callbacks -- Capture Electron main timers for deterministic tests.
    setTimeout(callback: () => void) {
      timers.push(callback);
    },
    URL,
  });
  await setImmediate();
  const trusted = { sender: contents, senderFrame: frame };
  const invoke = async (channel: string, event: unknown = trusted) => {
    const handler = handlers.get(channel);
    if (!handler) {
      throw new Error(`Missing IPC handler: ${channel}`);
    }
    return await Promise.resolve(handler(event));
  };
  return {
    abort,
    app,
    browserWindow: electron.BrowserWindow,
    setToolTip,
    authClient,
    contents,
    cookies,
    frame,
    handlers,
    invoke,
    openExternal,
    startDeadline,
    timers,
    trusted,
    win,
  };
};

test("the app, initial window and tray use the product name after startup", async () => {
  const { app, browserWindow, setToolTip } = await launch();
  expect(app.setName).toHaveBeenCalledWith("Test Chat");
  expect(app.setName.mock.invocationCallOrder[0]).toBeLessThan(
    browserWindow.mock.invocationCallOrder[0]
  );
  expect(browserWindow).toHaveBeenCalledWith(
    expect.objectContaining({
      title: "Test Chat",
      icon: path.join(import.meta.dir, "build", "icon.png"),
    })
  );
  expect(setToolTip).toHaveBeenCalledWith("Test Chat");
});

test("main-frame navigation and redirects stay on the configured app origin", async () => {
  const { contents } = await launch();
  for (const event of ["will-navigate", "will-redirect"]) {
    const preventDefault = mock(() => {});
    contents.emit(event, {
      isMainFrame: true,
      preventDefault,
      url: `${appUrl}/chat`,
    });
    expect(preventDefault).not.toHaveBeenCalled();
    contents.emit(event, {
      isMainFrame: true,
      preventDefault,
      url: `${appUrl}.other.test/`,
    });
    expect(preventDefault).toHaveBeenCalledTimes(1);
  }
});

test("a trusted main-frame navigation hands connector OAuth to the browser", async () => {
  const { contents, frame, openExternal } = await launch();
  const providerUrl = "https://provider.example.test/authorize?state=example";
  const preventDefault = mock(() => {});

  contents.emit("will-navigate", {
    initiator: frame,
    preventDefault,
    url: providerUrl,
  });
  expect(preventDefault).toHaveBeenCalledTimes(1);
  expect(openExternal).toHaveBeenCalledWith(providerUrl);

  contents.emit("will-navigate", {
    initiator: { ...frame },
    preventDefault,
    url: providerUrl,
  });
  contents.emit("will-navigate", {
    initiator: frame,
    preventDefault,
    url: "file:///example",
  });
  contents.emit("will-redirect", {
    initiator: frame,
    isMainFrame: true,
    preventDefault,
    url: providerUrl,
  });
  expect(preventDefault).toHaveBeenCalledTimes(4);
  expect(openExternal).toHaveBeenCalledTimes(1);
});

test("new windows are denied and only web URLs reach the browser", async () => {
  const { contents, openExternal } = await launch();
  const [[openWindow]] = contents.setWindowOpenHandler.mock.calls;
  for (const url of [
    "file:///example",
    "smb://example.test/",
    "custom:example",
    "not a URL",
  ]) {
    expect(openWindow({ url }).action).toBe("deny");
  }
  expect(openExternal).not.toHaveBeenCalled();

  const providerUrl = "https://provider.example.test/authorize?state=example";
  expect(openWindow({ url: providerUrl }).action).toBe("deny");
  expect(openWindow({ url: "http://example.test" }).action).toBe("deny");
  expect(openExternal.mock.calls).toEqual([
    [providerUrl],
    ["http://example.test/"],
  ]);
});

test("only the app's trusted main frame can use auth IPC", async () => {
  const { authClient, contents, frame, handlers, invoke, trusted } =
    await launch();
  expect(authClient.setupMain).toHaveBeenCalledWith(
    expect.objectContaining({ bridges: false })
  );
  expect(handlers.has("better-auth:authenticate")).toBe(false);
  const channels = [
    "better-auth:getUser",
    "better-auth:requestAuth",
    "better-auth:signOut",
    "chatjs:sync-auth-session",
    "chatjs:cancel-auth-flow",
    "chatjs:get-auth-state",
  ];
  const assertUntrusted = async (event: unknown = trusted) => {
    await Promise.all(
      channels.map(async (channel) => {
        const rejection: unknown = await invoke(channel, event).catch(
          (error: unknown) => error
        );
        expect(rejection).toHaveProperty(
          "message",
          "Untrusted sender for desktop auth IPC"
        );
      })
    );
  };
  await assertUntrusted({ ...trusted, sender: {} });
  await assertUntrusted({ ...trusted, senderFrame: { ...frame } });
  await assertUntrusted({ ...trusted, senderFrame: null });
  frame.url = "https://other.example.test";
  await assertUntrusted({ sender: contents, senderFrame: frame });
  frame.url = appUrl;
  frame.origin = "null";
  await assertUntrusted();
  frame.origin = appUrl;
  expect(authClient.getSession).not.toHaveBeenCalled();
  expect(authClient.requestAuth).not.toHaveBeenCalled();
  expect(authClient.signOut).not.toHaveBeenCalled();
  expect(await invoke("better-auth:getUser")).toEqual(user);
});

test("cookie sync preserves the full session token and makes it HttpOnly", async () => {
  const { cookies, invoke } = await launch();
  await invoke("chatjs:sync-auth-session");
  expect(cookies.set).toHaveBeenCalledWith({
    httpOnly: true,
    name: cookieName,
    path: "/",
    secure: true,
    url: appUrl,
    value: token,
  });
  expect(cookies.set).toHaveBeenCalledWith(
    expect.objectContaining({
      httpOnly: false,
      name: "chatjs.state",
    })
  );
});

test("a stalled session check reaches the polling deadline and allows another sign-in", async () => {
  const { abort, app, authClient, contents, invoke, startDeadline, timers } =
    await launch();
  authClient.getSession.mockImplementationOnce(async (options) => {
    if (!options) {
      throw new Error("Missing polling deadline");
    }
    await once(options.fetchOptions.signal, "abort");
    throw new Error("Deadline exceeded");
  });

  await invoke("better-auth:requestAuth");
  contents.isLoadingMainFrame.mockReturnValue(true);
  app.emit("second-instance", {}, [
    "chat.exe",
    "chatjs://auth/callback#token=first",
  ]);
  await setImmediate();
  timers.shift()?.();
  expect(authClient.authenticate).toHaveBeenCalledWith({
    token: "first",
    fetchOptions: { signal: abort.signal },
  });
  expect(startDeadline).toHaveBeenCalledWith(8000);
  expect(authClient.getSession).toHaveBeenCalledWith({
    fetchOptions: { signal: abort.signal },
  });
  abort.abort();
  await setImmediate();
  expect(await invoke("chatjs:get-auth-state")).toMatchObject({
    status: "timed-out",
  });

  expect(contents.reloadIgnoringCache).not.toHaveBeenCalled();
  contents.executeJavaScript.mockClear();
  contents.isLoadingMainFrame.mockReturnValue(false);
  contents.emit("did-finish-load");
  expect(contents.executeJavaScript).toHaveBeenCalledTimes(1);
  expect(contents.executeJavaScript.mock.calls[0]?.[0]).toContain("?.remove()");

  await invoke("better-auth:requestAuth");
  expect(authClient.requestAuth).toHaveBeenCalledTimes(2);
  expect(await invoke("chatjs:get-auth-state")).toMatchObject({
    status: "awaiting-browser",
  });
});

test("an ordinary second launch restores a minimized or tray-hidden window", async () => {
  const { app, win } = await launch();
  const preventDefault = mock(() => {});
  win.emit("close", { preventDefault });
  expect(preventDefault).toHaveBeenCalled();
  expect(win.hide).toHaveBeenCalled();
  app.emit("second-instance", {}, ["chat.exe"]);
  expect(win.show).toHaveBeenCalledTimes(1);
  expect(win.focus).toHaveBeenCalledTimes(1);
  expect(win.restore).not.toHaveBeenCalled();

  win.isMinimized.mockReturnValue(true);
  app.emit("second-instance", {}, ["chat.exe"]);
  expect(win.restore).toHaveBeenCalledTimes(1);
  expect(win.show).toHaveBeenCalledTimes(2);
  expect(win.focus).toHaveBeenCalledTimes(2);
});

test("launch and reopen route a link to the configured app, preserving thread state", async () => {
  const { app, win } = await launch([
    "app",
    "chatjs://open/board/c/docs?thread=thread1",
  ]);
  expect(win.loadURL).toHaveBeenCalledWith(
    `${appUrl}/board/c/docs?thread=thread1`
  );
  const preventDefault = mock(() => {});
  app.emit("open-url", { preventDefault }, "chatjs://open/board/tasks");
  expect(preventDefault).toHaveBeenCalled();
  expect(win.loadURL).toHaveBeenLastCalledWith(`${appUrl}/board/tasks`);
  app.emit("second-instance", {}, ["app", "chatjs://open/chat/c-123#turn-1"]);
  expect(win.loadURL).toHaveBeenLastCalledWith(`${appUrl}/chat/c-123#turn-1`);
  expect(win.show).toHaveBeenCalledTimes(2);
});

test("foreign schemes, credentials and fake callback URLs cannot navigate or authorize", async () => {
  const { app, win, authClient, invoke } = await launch();
  await invoke("better-auth:requestAuth");
  for (const link of [
    "https://auth/callback#token=bad",
    "wrong://open/board",
    "chatjs://untrusted/callback#token=bad",
    "chatjs://auth/wrong#token=bad",
    "chatjs://fake@auth/callback#token=bad",
    "chatjs://open//other.test",
    "chatjs://open/../api/dev-login",
    "chatjs://open/device-login",
    "chatjs://open/board/../device-login",
    "chatjs://open/board/..\\device-login",
    "chatjs://open/%61pi/dev-login",
    "chatjs://open:123/board",
    "chatjs://user@open/board",
  ]) {
    app.emit("open-url", { preventDefault() {} }, link);
  }
  await setImmediate();
  expect(win.loadURL).toHaveBeenCalledTimes(1);
  expect(authClient.authenticate).not.toHaveBeenCalled();
});

test("downloads require the active renderer and an unbroken same-origin URL chain", async () => {
  const { contents } = await launch();
  const preventDefault = mock(() => {});
  const download = (chain: string[], sender: unknown = contents) => {
    contents.session.emit(
      "will-download",
      { preventDefault },
      { getURLChain: () => chain },
      sender
    );
  };
  const file = `${appUrl}/api/workspace/board/attachments/test`;
  download([file]);
  download([`blob:${appUrl}/file`]);
  expect(preventDefault).not.toHaveBeenCalled();
  download([file, "https://elsewhere.example/file"]);
  download(["file:///etc/private"]);
  download([file], {});
  download([]);
  expect(preventDefault).toHaveBeenCalledTimes(4);
});

test("auth failures never forward token-bearing provider errors to the renderer", async () => {
  const { app, authClient, invoke } = await launch();
  authClient.authenticate.mockImplementationOnce(async () => {
    await setImmediate();
    throw new Error("sensitive-test-token");
  });
  await invoke("better-auth:requestAuth");
  const link = "chatjs://auth/callback#token=example";
  app.emit("open-url", { preventDefault() {} }, link);
  app.emit("open-url", { preventDefault() {} }, link);
  await setImmediate();
  await setImmediate();
  expect(authClient.authenticate).toHaveBeenCalledTimes(1);
  const state = await invoke("chatjs:get-auth-state");
  expect(state).toMatchObject({ status: "error" });
  expect(JSON.stringify(state)).not.toContain("sensitive-test-token");
});

test("a returning user restores the HttpOnly cookie before opening their first thread", async () => {
  const { cookies, win } = await launch(
    ["app", "chatjs://open/board/tasks"],
    true
  );
  expect(cookies.set).toHaveBeenCalled();
  expect(win.loadURL).toHaveBeenCalledWith(`${appUrl}/board/tasks`);
  expect(cookies.set.mock.invocationCallOrder[0]).toBeLessThan(
    win.loadURL.mock.invocationCallOrder[0]
  );
});

test.each([false, true])(
  "desktop refresh waits for session cookies (cancelled: %s)",
  async (cancelled) => {
    const { app, contents, cookies, invoke, timers } = await launch();
    const write = Promise.withResolvers<undefined>();
    cookies.set.mockImplementationOnce(async () => {
      await write.promise;
    });
    await invoke("better-auth:requestAuth");
    app.emit(
      "open-url",
      { preventDefault() {} },
      "chatjs://auth/callback#token=example"
    );
    await setImmediate();
    timers.shift()?.();
    await setImmediate();
    expect(cookies.set).toHaveBeenCalled();
    expect(contents.reloadIgnoringCache).not.toHaveBeenCalled();
    if (cancelled) {
      await invoke("chatjs:cancel-auth-flow");
    }
    write.resolve(undefined);
    await setImmediate();
    expect(contents.reloadIgnoringCache).toHaveBeenCalledTimes(
      cancelled ? 0 : 1
    );
    expect(await invoke("chatjs:get-auth-state")).toMatchObject({
      status: "idle",
    });
  }
);

test("a stalled token exchange exits finishing and allows retry", async () => {
  const { abort, app, authClient, contents, invoke, timers } = await launch();
  authClient.authenticate.mockImplementationOnce(async ({ fetchOptions }) => {
    await once(fetchOptions.signal, "abort");
    throw new Error("Deadline exceeded");
  });
  await invoke("better-auth:requestAuth");
  app.emit(
    "open-url",
    { preventDefault() {} },
    "chatjs://auth/callback#token=example"
  );
  await setImmediate();
  expect(await invoke("chatjs:get-auth-state")).toMatchObject({
    status: "finishing",
  });
  abort.abort();
  await setImmediate();
  expect(await invoke("chatjs:get-auth-state")).toMatchObject({
    status: "error",
  });
  expect(timers).toHaveLength(0);
  expect(contents.reloadIgnoringCache).not.toHaveBeenCalled();
  await invoke("better-auth:requestAuth");
  expect(authClient.requestAuth).toHaveBeenCalledTimes(2);
});

test("a rejected exchange never restores a previous account", async () => {
  const { app, authClient, contents, invoke, timers } = await launch();
  authClient.authenticate.mockResolvedValueOnce({ error: { status: 401 } });
  await invoke("better-auth:requestAuth");
  app.emit(
    "open-url",
    { preventDefault() {} },
    "chatjs://auth/callback#token=expired"
  );
  await setImmediate();
  expect(await invoke("chatjs:get-auth-state")).toMatchObject({
    status: "error",
  });
  expect(timers).toHaveLength(0);
  expect(authClient.getSession).not.toHaveBeenCalled();
  expect(contents.reloadIgnoringCache).not.toHaveBeenCalled();
});
