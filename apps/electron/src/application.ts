import {
  APP_NAME,
  APP_SCHEME,
  APP_URL,
  UPDATE_REPOSITORY,
  WINDOW_DEFAULTS,
  ELECTRON_AUTH_COOKIE_PREFIX,
  ELECTRON_AUTH_CALLBACK_PATH,
} from "./config";
import {
  BrowserWindow,
  Menu,
  Tray,
  app,
  ipcMain,
  nativeImage,
  shell,
} from "electron";
import {
  hasSessionCookie,
  isBetterAuthCookieName,
  isSessionTokenCookieName,
} from "./lib/auth-cookies";
import type { IpcMainInvokeEvent, MenuItemConstructorOptions } from "electron";
import {
  electronAuthClient,
  canRestoreSession,
  rememberSession,
} from "./lib/auth-client";
import { parseAuthRequestOptions } from "./auth-request-options";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const APP_ORIGIN = new URL(APP_URL).origin;

const AUTH_FLOW_ID_INCREMENT = 1;
const AUTH_REFRESH_DELAY_MS = 250;
const AUTH_SESSION_POLL_INTERVAL_MS = 250;
const AUTH_SESSION_TIMEOUT_MS = 8000;
const COOKIE_NAME_START_INDEX = 0;
const COOKIE_SEPARATOR_LENGTH = 1;
const DEV_ENTRY_ARG_INDEX = 1;
const DEV_ENTRY_MIN_ARGS = 2;
const EMPTY_WINDOW_COUNT = 0;
const SQUIRREL_FIRST_RUN_DELAY_MS = 10_000;

// Disable GPU acceleration in WSL / headless environments to prevent D3D12 crashes.
const isWslOrHeadless =
  (process.env.WSL_DISTRO_NAME ?? "") !== "" ||
  (process.env.WSLENV ?? "") !== "";
if (isWslOrHeadless) {
  app.disableHardwareAcceleration();
  app.commandLine.appendSwitch("disable-gpu");
  app.commandLine.appendSwitch("disable-software-rasterizer");
}
let isQuitting = false;
let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let pendingAuthRefreshTimer: ReturnType<typeof setTimeout> | null = null;
let currentAuthOverlayMessage: string | null = null;
let isAuthFlowInProgress = false;
let currentAuthFlowId = 0;
const gotSingleInstanceLock = app.requestSingleInstanceLock();

interface AuthOverlayWindow {
  readonly isDestroyed: BrowserWindow["isDestroyed"];
  readonly webContents: {
    readonly executeJavaScript: Electron.WebContents["executeJavaScript"];
    readonly isLoadingMainFrame: Electron.WebContents["isLoadingMainFrame"];
    readonly once: Electron.WebContents["once"];
  };
}

interface AuthSessionWindow {
  readonly webContents: {
    readonly session: {
      readonly cookies: {
        readonly get: Electron.Cookies["get"];
        readonly remove: Electron.Cookies["remove"];
        readonly set: Electron.Cookies["set"];
      };
    };
  };
}

type AuthRendererState =
  | {
      readonly status: "idle";
      readonly message: null;
    }
  | {
      readonly status: "awaiting-browser" | "finishing" | "timed-out" | "error";
      readonly message: string;
      readonly detail?: string | null;
    };

let currentAuthState: AuthRendererState = {
  message: null,
  status: "idle",
};

if (!gotSingleInstanceLock) {
  app.quit();
}

const registerProtocolClient = (): void => {
  if (process.defaultApp) {
    if (
      process.platform === "win32" &&
      process.argv.length >= DEV_ENTRY_MIN_ARGS
    ) {
      app.setAsDefaultProtocolClient(APP_SCHEME, process.execPath, [
        path.resolve(process.argv[DEV_ENTRY_ARG_INDEX]),
      ]);
      return;
    }

    console.info(
      `[electron-main] skipping ${APP_SCHEME} protocol registration in development on ${process.platform}; packaged builds handle deep links normally.`
    );
    return;
  }

  app.setAsDefaultProtocolClient(APP_SCHEME);
};

const parseWebUrl = (url: string): URL | null => {
  const parsed = URL.parse(url);
  return parsed &&
    !parsed.username &&
    !parsed.password &&
    (parsed.protocol === "https:" || parsed.protocol === "http:")
    ? parsed
    : null;
};

const openInBrowser = async (url: string): Promise<void> => {
  const destination = parseWebUrl(url);
  if (!destination) {
    return;
  }
  try {
    await shell.openExternal(destination.href);
  } catch {
    console.warn("[electron-main] failed to open link in browser");
  }
};

const isAppUrl = (url: string): boolean =>
  parseWebUrl(url)?.origin === APP_ORIGIN;

const isAppMainFrame = (
  contents: Electron.WebContents,
  frame: Electron.WebFrameMain | null | undefined
): boolean =>
  frame !== null &&
  frame !== undefined &&
  frame === contents.mainFrame &&
  frame.origin === APP_ORIGIN &&
  isAppUrl(frame.url);

const assertAppAuthSender = ({
  sender,
  senderFrame,
}: IpcMainInvokeEvent): void => {
  if (
    !mainWindow ||
    mainWindow.isDestroyed() ||
    sender !== mainWindow.webContents ||
    !isAppMainFrame(sender, senderFrame)
  ) {
    throw new Error("Untrusted sender for desktop auth IPC");
  }
};

const showMainWindow = (): void => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }
  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }
  mainWindow.show();
  mainWindow.focus();
};

const broadcastAuthState = (): void => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  mainWindow.webContents.send("chatjs:auth-state-changed", currentAuthState);
};

const setAuthOverlay = async (
  win: AuthOverlayWindow | null,
  options:
    | {
        readonly visible: false;
      }
    | {
        readonly visible: true;
        readonly message: string;
      }
): Promise<void> => {
  if (!win || win.isDestroyed()) {
    return;
  }

  currentAuthOverlayMessage = options.visible ? options.message : null;

  const script = options.visible
    ? `
(() => {
  const message = ${JSON.stringify(options.message)};
  const existing = document.getElementById("chatjs-electron-auth-overlay");
  if (existing) existing.remove();
  const styles = getComputedStyle(document.documentElement);
  const background = styles.getPropertyValue("--background").trim() || "hsl(0 0% 97.0392%)";
  const foreground = styles.getPropertyValue("--foreground").trim() || "hsl(0 0% 20%)";
  const card = styles.getPropertyValue("--card").trim() || "hsl(0 0% 100%)";
  const border = styles.getPropertyValue("--border").trim() || "hsl(220 13% 91%)";
  const mutedForeground =
    styles.getPropertyValue("--muted-foreground").trim() || "hsl(220 8.9362% 46.0784%)";
  const primary = styles.getPropertyValue("--primary").trim() || "hsl(217.2193 91.2195% 59.8039%)";
  const radius = styles.getPropertyValue("--radius").trim() || "0.75rem";
  const overlay = document.createElement("div");
  overlay.id = "chatjs-electron-auth-overlay";
  overlay.style.position = "fixed";
  overlay.style.inset = "0";
  overlay.style.zIndex = "999999";
  overlay.style.display = "flex";
  overlay.style.alignItems = "center";
  overlay.style.justifyContent = "center";
  overlay.style.background = "color-mix(in srgb, " + background + " 82%, transparent)";
  overlay.style.backdropFilter = "blur(10px)";
  overlay.style.webkitBackdropFilter = "blur(10px)";
  overlay.innerHTML = \`
    <div style="display:flex;min-width:320px;max-width:360px;flex-direction:column;align-items:center;gap:14px;padding:28px 32px;border:1px solid \${border};border-radius:calc(\${radius} + 4px);background:\${card};box-shadow:0 18px 50px rgba(15,23,42,0.12);font-family:var(--font-geist, ui-sans-serif, system-ui, sans-serif);color:\${foreground};">
      <div style="width:28px;height:28px;border-radius:9999px;border:3px solid color-mix(in srgb, \${mutedForeground} 28%, transparent);border-top-color:\${primary};animation:chatjs-electron-spin 0.8s linear infinite;"></div>
      <div id="chatjs-electron-auth-overlay-message" style="font-size:15px;font-weight:600;"></div>
      <div style="font-size:13px;color:\${mutedForeground};text-align:center;">You can return here once the browser finishes.</div>
    </div>
  \`;
  overlay.querySelector("#chatjs-electron-auth-overlay-message").textContent = message;
  if (!document.getElementById("chatjs-electron-auth-overlay-style")) {
    const style = document.createElement("style");
    style.id = "chatjs-electron-auth-overlay-style";
    style.textContent = "@keyframes chatjs-electron-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }";
    document.head.appendChild(style);
  }
  document.body.appendChild(overlay);
})();
`
    : `
(() => {
  document.getElementById("chatjs-electron-auth-overlay")?.remove();
})();
`;

  try {
    if (win.webContents.isLoadingMainFrame()) {
      win.webContents.once("did-finish-load", (): void => {
        if (options.visible && currentAuthOverlayMessage !== options.message) {
          return;
        }
        void (async (): Promise<void> => {
          try {
            await win.webContents.executeJavaScript(script);
          } catch {
            console.warn("[electron-main] failed to update auth overlay");
          }
        })();
      });
      return;
    }

    await win.webContents.executeJavaScript(script);
  } catch {
    console.warn("[electron-main] failed to update auth overlay");
  }
};

const setAuthState = async (nextState: AuthRendererState): Promise<void> => {
  currentAuthState = nextState;
  broadcastAuthState();

  if (
    nextState.status === "idle" ||
    nextState.status === "timed-out" ||
    nextState.status === "error"
  ) {
    await setAuthOverlay(mainWindow, { visible: false });
    return;
  }

  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  // Let the renderer-owned shadcn overlay handle normal auth states when the
  // app page is already loaded. Keep the main-process DOM overlay only as a
  // fallback during main-frame loads, where React cannot render yet.
  if (mainWindow.webContents.isLoadingMainFrame()) {
    await setAuthOverlay(mainWindow, {
      message: nextState.message,
      visible: true,
    });
    return;
  }

  await setAuthOverlay(mainWindow, { visible: false });
};

const resetAuthFlow = async (): Promise<void> => {
  if (pendingAuthRefreshTimer) {
    clearTimeout(pendingAuthRefreshTimer);
    pendingAuthRefreshTimer = null;
  }

  isAuthFlowInProgress = false;
  currentAuthFlowId += AUTH_FLOW_ID_INCREMENT;

  await setAuthState({
    message: null,
    status: "idle",
  });
};

// Configure the SDK before readiness. The application handles deep links and
// registers its own IPC handlers so every auth invocation checks the sender.
electronAuthClient.setupMain({
  bridges: false,
  getWindow: () => mainWindow,
  scheme: false,
});

registerProtocolClient();

ipcMain.handle(
  "better-auth:requestAuth",
  async (event: IpcMainInvokeEvent, options: unknown): Promise<void> => {
    assertAppAuthSender(event);

    if (isAuthFlowInProgress) {
      showMainWindow();
      return;
    }

    isAuthFlowInProgress = true;
    currentAuthFlowId += AUTH_FLOW_ID_INCREMENT;

    await setAuthState({
      message: "Waiting for sign-in in your browser...",
      status: "awaiting-browser",
    });

    try {
      await electronAuthClient.requestAuth(parseAuthRequestOptions(options));
    } catch {
      isAuthFlowInProgress = false;
      await setAuthState({
        message: "Couldn't open the browser sign-in flow.",
        status: "error",
      });
      throw new Error("Could not start browser sign-in.");
    }
  }
);

ipcMain.handle(
  "chatjs:cancel-auth-flow",
  async (event: IpcMainInvokeEvent): Promise<void> => {
    assertAppAuthSender(event);
    await resetAuthFlow();
  }
);
const syncAuthSessionCookies = async (
  win?: AuthSessionWindow | null
): Promise<void> => {
  const targetWindow = win ?? mainWindow;
  if (!targetWindow) {
    return;
  }
  const targetSession = targetWindow.webContents.session;

  const url = new URL(APP_URL);
  const existingCookies = await targetSession.cookies.get({ url: url.origin });

  await Promise.all(
    existingCookies
      .filter((cookie: Readonly<Electron.Cookie>): boolean =>
        isBetterAuthCookieName(cookie.name, ELECTRON_AUTH_COOKIE_PREFIX)
      )
      .map(async (cookie: Readonly<Electron.Cookie>): Promise<void> => {
        await targetSession.cookies.remove(url.origin, cookie.name);
      })
  );

  const cookieHeader = electronAuthClient.getCookie();
  rememberSession(hasSessionCookie(cookieHeader));

  if (!cookieHeader) {
    return;
  }

  const cookies = cookieHeader
    .split(/;\s*/u)
    .map((entry: string): Readonly<{ name: string; value: string }> | null => {
      const index = entry.indexOf("=");
      if (index < COOKIE_SEPARATOR_LENGTH) {
        return null;
      }

      return {
        name: entry.slice(COOKIE_NAME_START_INDEX, index),
        value: entry.slice(index + COOKIE_SEPARATOR_LENGTH),
      };
    })
    .filter((cookie) => cookie !== null)
    .filter((cookie: Readonly<{ name: string; value: string }>): boolean =>
      isBetterAuthCookieName(cookie.name, ELECTRON_AUTH_COOKIE_PREFIX)
    );

  await Promise.all(
    cookies.map(
      async (
        cookie: Readonly<{ name: string; value: string }>
      ): Promise<void> => {
        await targetSession.cookies.set({
          httpOnly: isSessionTokenCookieName(cookie.name),
          name: cookie.name,
          path: "/",
          secure: url.protocol === "https:",
          url: url.origin,
          value: cookie.value,
        });
      }
    )
  );
};

ipcMain.handle("better-auth:signOut", async (event: IpcMainInvokeEvent) => {
  assertAppAuthSender(event);
  await resetAuthFlow();
  const result = await electronAuthClient.signOut();
  await syncAuthSessionCookies();
  return result;
});
ipcMain.handle("better-auth:getUser", async (event: IpcMainInvokeEvent) => {
  assertAppAuthSender(event);
  const sessionResult = await electronAuthClient.getSession();
  const sessionData = sessionResult.data;
  if (!sessionData) {
    return null;
  }
  return sessionData.user ?? null;
});

const getAppAssetPath = (...segments: readonly string[]): string =>
  path.join(app.getAppPath(), ...segments);

const authenticateFromDeepLink = async (parsed: URL): Promise<boolean> => {
  try {
    if (
      !isAuthFlowInProgress ||
      currentAuthState.status !== "awaiting-browser"
    ) {
      return false;
    }

    if (
      `/${parsed.hostname}${parsed.pathname}` !== ELECTRON_AUTH_CALLBACK_PATH ||
      parsed.search !== "" ||
      !parsed.hash.startsWith("#token=")
    ) {
      return false;
    }

    const token = parsed.hash.slice("#token=".length);
    if (!/^[a-zA-Z0-9_-]+(?:(?:%3D|=){1,2})?$/iu.test(token)) {
      return false;
    }

    await setAuthState({
      message: "Finishing sign-in...",
      status: "finishing",
    });
    const result = await electronAuthClient.authenticate({
      token,
      fetchOptions: { signal: AbortSignal.timeout(AUTH_SESSION_TIMEOUT_MS) },
    });
    if (result.error) {
      throw new Error("Desktop session exchange failed");
    }
    return true;
  } catch {
    console.error("[electron-main] deep link authentication failed");
    isAuthFlowInProgress = false;
    await setAuthState({
      message: "We couldn't finish sign-in automatically.",
      status: "error",
    });
    return false;
  }
};

const waitForElectronSession = async (
  timeoutMs = AUTH_SESSION_TIMEOUT_MS
): Promise<boolean> => {
  const deadline = performance.now() + timeoutMs;
  // Use the same deadline for every request, including response body reads.
  const signal = AbortSignal.timeout(timeoutMs);

  while (!signal.aborted && performance.now() < deadline) {
    const cookieHeader = electronAuthClient.getCookie();
    const hasCookie = hasSessionCookie(cookieHeader);

    try {
      // oxlint-disable-next-line no-await-in-loop -- Poll sequentially until the native cookie and server session agree.
      const sessionResult = await electronAuthClient.getSession({
        fetchOptions: { signal },
      });
      const sessionData = sessionResult.data;
      const hasUser = Boolean(sessionData && sessionData.user);

      if (hasCookie && hasUser && performance.now() < deadline) {
        return true;
      }
    } catch {
      if (signal.aborted) {
        return false;
      }
      console.warn("[electron-main] session check failed while waiting");
    }

    const remainingMs = deadline - performance.now();
    if (remainingMs <= 0) {
      break;
    }
    // oxlint-disable-next-line no-await-in-loop -- Back off between session polls rather than issue overlapping requests.
    await sleep(Math.min(AUTH_SESSION_POLL_INTERVAL_MS, remainingMs));
  }

  return false;
};

const scheduleAuthRefresh = (): void => {
  const targetWindow = mainWindow;
  const authFlowId = currentAuthFlowId;

  if (!targetWindow) {
    console.warn("[electron-main] scheduleAuthRefresh without a window");
    return;
  }

  if (pendingAuthRefreshTimer) {
    clearTimeout(pendingAuthRefreshTimer);
  }

  targetWindow.show();
  targetWindow.focus();

  pendingAuthRefreshTimer = setTimeout((): void => {
    void (async (): Promise<void> => {
      try {
        const ready = await waitForElectronSession();
        if (authFlowId !== currentAuthFlowId) {
          return;
        }

        if (!ready) {
          isAuthFlowInProgress = false;
          await setAuthState({
            detail: "Please try the browser flow again.",
            message:
              "Still waiting for the desktop app to finish signing in...",
            status: "timed-out",
          });
          return;
        }

        await syncAuthSessionCookies(targetWindow);
        if (authFlowId !== currentAuthFlowId) {
          return;
        }
        isAuthFlowInProgress = false;
        await setAuthState({
          message: null,
          status: "idle",
        });
        // The browser callback can refresh the guest page before the final
        // cookie write. Load the current route with the confirmed session.
        if (
          authFlowId === currentAuthFlowId &&
          targetWindow === mainWindow &&
          !targetWindow.isDestroyed()
        ) {
          targetWindow.webContents.reloadIgnoringCache();
        }
      } catch {
        if (authFlowId !== currentAuthFlowId) {
          return;
        }
        console.error("[electron-main] auth refresh failed");
        isAuthFlowInProgress = false;
        await setAuthState({
          message: "Sign-in refresh failed.",
          status: "error",
        });
      }
    })();
    pendingAuthRefreshTimer = null;
  }, AUTH_REFRESH_DELAY_MS);
};

// macOS can deliver open-url before ready. Windows and Linux put the first
// link in argv and subsequent links in second-instance.
const commandLink = (argv: readonly string[]) =>
  argv.find((value) => value.startsWith(`${APP_SCHEME}://`));

const parseLink = (value: string): URL | undefined => {
  const link = URL.parse(value);
  if (
    !link ||
    link.protocol !== `${APP_SCHEME}:` ||
    link.username ||
    link.password ||
    link.port
  ) {
    return undefined;
  }
  return link;
};

const appDestination = (link: URL): string | undefined => {
  if (link.hostname !== "open" || !link.pathname.startsWith("/")) {
    return undefined;
  }
  // The installed HTTP origin can normalize paths differently from the
  // custom scheme. Check the exact pathname that the renderer will load.
  const target = new URL(APP_URL);
  target.pathname = link.pathname;
  if (
    target.pathname.split("/")[1].includes("%") ||
    /^\/(?:[/\\]|api(?:\/|$)|_next(?:\/|$)|device-login(?:\/|$))/iu.test(
      target.pathname
    )
  ) {
    return undefined;
  }
  target.search = link.search;
  target.hash = link.hash;
  return target.href;
};

const initialLink = parseLink(commandLink(process.argv) ?? "");
let pendingDestination = initialLink && appDestination(initialLink);

const openDeepLink = async (value: string): Promise<void> => {
  const link = parseLink(value);
  if (!link) {
    return;
  }
  if (link.hostname !== "open") {
    if (await authenticateFromDeepLink(link)) {
      scheduleAuthRefresh();
    }
    return;
  }
  const destination = appDestination(link);
  if (destination === undefined) {
    return;
  }
  if (!mainWindow) {
    pendingDestination = destination;
    return;
  }
  showMainWindow();
  try {
    await mainWindow.loadURL(destination);
  } catch {
    console.warn("[electron-main] Could not open the requested page");
  }
};

const createWindow = (): BrowserWindow => {
  const win = new BrowserWindow({
    ...WINDOW_DEFAULTS,
    title: APP_NAME,
    icon: getAppAssetPath("build", "icon.png"),
    ...(process.platform === "darwin" || process.platform === "win32"
      ? { titleBarStyle: "default" as const }
      : { titleBarOverlay: true, titleBarStyle: "hidden" as const }),
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      preload: getAppAssetPath("dist", "preload.js"),
    },
  });

  if (process.platform === "win32" || process.platform === "linux") {
    win.removeMenu();
  }

  win.webContents.on("will-navigate", (event) => {
    if (isAppUrl(event.url)) {
      return;
    }
    event.preventDefault();

    // Connector authorization navigates directly from the app to the provider.
    if (isAppMainFrame(win.webContents, event.initiator)) {
      void openInBrowser(event.url);
    }
  });
  win.webContents.on("will-redirect", (event) => {
    if (event.isMainFrame && !isAppUrl(event.url)) {
      event.preventDefault();
    }
  });

  const initialPage = pendingDestination ?? APP_URL;
  void (async () => {
    try {
      if (canRestoreSession()) {
        await syncAuthSessionCookies(win);
      }
    } catch {
      console.warn("[electron-main] Could not restore the previous session");
    }
    try {
      await win.loadURL(initialPage);
    } catch {
      console.warn("[electron-main] Could not load the configured app");
    }
  })();
  pendingDestination = undefined;

  win.webContents.on("did-finish-load", (): void => {
    const overlayMessage = currentAuthOverlayMessage;
    if (overlayMessage !== null && overlayMessage !== "") {
      void setAuthOverlay(win, {
        message: overlayMessage,
        visible: true,
      });
    }
  });

  // Only web links, including OAuth popups, may leave Electron.
  win.webContents.setWindowOpenHandler(({ url }: Readonly<{ url: string }>) => {
    void openInBrowser(url);
    return { action: "deny" };
  });

  // Minimize to tray on close
  win.on("close", (event: Pick<Electron.Event, "preventDefault">): void => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });

  if (!app.isPackaged) {
    win.webContents.openDevTools({ mode: "detach" });
  }

  return win;
};
const createTray = (): Tray => {
  const iconPath = getAppAssetPath("build", "icon.png");
  const trayIcon = nativeImage.createFromPath(iconPath);
  const trayInstance = new Tray(trayIcon.resize({ height: 16, width: 16 }));

  const contextMenu = Menu.buildFromTemplate([
    {
      click: (): void => {
        if (mainWindow) {
          mainWindow.show();
        }
        if (mainWindow) {
          mainWindow.focus();
        }
      },
      label: `Show ${APP_NAME}`,
    },
    { type: "separator" },
    {
      click: (): void => {
        isQuitting = true;
        app.quit();
      },
      label: "Quit",
    },
  ]);

  trayInstance.setToolTip(APP_NAME);
  trayInstance.setContextMenu(contextMenu);

  trayInstance.on("click", (): void => {
    if (mainWindow && mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      if (mainWindow) {
        mainWindow.show();
      }
      if (mainWindow) {
        mainWindow.focus();
      }
    }
  });

  return trayInstance;
};
const setupApplicationMenu = (): void => {
  if (process.platform !== "darwin") {
    return;
  }

  const template: MenuItemConstructorOptions[] = [
    {
      label: APP_NAME,
      submenu: [
        { role: "about" },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      role: "editMenu",
    },
    ...(app.isPackaged
      ? []
      : ([
          {
            role: "viewMenu",
            submenu: [
              { role: "reload" },
              { role: "forceReload" },
              { type: "separator" },
              { role: "toggleDevTools" },
            ],
          },
        ] satisfies MenuItemConstructorOptions[])),
    {
      role: "windowMenu",
    },
  ];

  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
};

const quiet = () => {
  // Suppress raw feed URLs and diagnostics from the updater.
};

const setupAutoUpdater = async (): Promise<void> => {
  if (UPDATE_REPOSITORY === undefined) {
    return;
  }

  try {
    if (
      process.platform === "win32" &&
      process.argv.includes("--squirrel-firstrun")
    ) {
      // Squirrel holds the updater lock briefly after installation. Only delay
      // the update check; the window and tray have already started normally.
      await sleep(SQUIRREL_FIRST_RUN_DELAY_MS);
    }
    const { UpdateSourceType, updateElectronApp } =
      await import("update-electron-app");

    updateElectronApp({
      updateSource: {
        type: UpdateSourceType.ElectronPublicUpdateService,
        repo: UPDATE_REPOSITORY,
      },
      logger: {
        log: quiet,
        info: quiet,
        warn: () => {
          console.warn("[electron-main] Update warning");
        },
        error: () => {
          console.error("[electron-main] Update unavailable");
        },
      },
      notifyUser: true,
      updateInterval: "1 hour",
    });
  } catch {
    console.warn(
      "[electron-main] update-electron-app is unavailable; automatic updates are disabled."
    );
  }
};

ipcMain.handle(
  "chatjs:sync-auth-session",
  async (event: IpcMainInvokeEvent): Promise<void> => {
    assertAppAuthSender(event);
    await syncAuthSessionCookies();
  }
);
ipcMain.handle("chatjs:get-auth-state", (event: IpcMainInvokeEvent) => {
  assertAppAuthSender(event);
  return currentAuthState;
});

void (async (): Promise<void> => {
  await app.whenReady();
  app.setName(APP_NAME);
  setupApplicationMenu();
  mainWindow = createWindow();
  mainWindow.webContents.session.on("will-download", (event, item, sender) => {
    const chain = item.getURLChain();
    if (
      sender !== mainWindow?.webContents ||
      chain.length === 0 ||
      !chain.every((entry) => {
        const target = URL.parse(entry);
        return (
          isAppUrl(entry) ||
          (target?.protocol === "blob:" && target.origin === APP_ORIGIN)
        );
      })
    ) {
      event.preventDefault();
    }
  });
  tray = createTray();
  void setupAutoUpdater();

  app.on("activate", (): void => {
    if (BrowserWindow.getAllWindows().length === EMPTY_WINDOW_COUNT) {
      mainWindow = createWindow();
    } else if (mainWindow) {
      mainWindow.show();
    }
  });
})();

app.on("open-url", (event, url): void => {
  event.preventDefault();
  void openDeepLink(url);
});

app.on(
  "second-instance",
  (_event: unknown, commandLine: readonly string[]): void => {
    const link = commandLink(commandLine);
    if (link === undefined) {
      showMainWindow();
    } else {
      void openDeepLink(link);
    }
  }
);
app.on("before-quit", (): void => {
  isQuitting = true;
  if (tray) {
    tray.destroy();
  }
});

app.on("window-all-closed", (): void => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
