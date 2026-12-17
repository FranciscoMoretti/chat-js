import { createHash } from "node:crypto";
import {
  APP_SCHEME,
  APP_URL,
  ELECTRON_AUTH_CALLBACK_PATH,
  ELECTRON_AUTH_CLIENT_ID,
  ELECTRON_AUTH_COOKIE_PREFIX,
} from "../config";
import { createAuthClient } from "better-auth/client";
import { electronClient } from "@better-auth/electron/client";
import { app, safeStorage } from "electron";
import { storage } from "@better-auth/electron/storage";

if (!app.isPackaged) {
  Object.defineProperty(safeStorage, "isEncryptionAvailable", {
    configurable: true,
    value: (): boolean => false,
  });
}
const memoryStorage = (): {
  getItem: (key: string) => unknown;
  setItem: (key: string, value: unknown) => void;
} => {
  const store = new Map<string, unknown>();

  return {
    getItem: (key: string): unknown => store.get(key) ?? null,
    setItem: (key: string, value: unknown): void => {
      store.set(key, value);
    },
  };
};

// Two deployments can share an app name. Never transfer their native cookies.
const originKey = createHash("sha256").update(APP_URL).digest("hex");
const sessionFile = app.isPackaged
  ? storage({ configName: `session-${originKey}` })
  : undefined;
const volatileSession = memoryStorage();

// Electron can report encryption available with a hardcoded password on Linux.
// Check lazily: before app readiness the selected backend is still unknown.
const protectedSession = (): ReturnType<typeof storage> | undefined => {
  if (!sessionFile || !safeStorage.isEncryptionAvailable()) {
    return undefined;
  }
  if (process.platform === "linux") {
    const backend = safeStorage.getSelectedStorageBackend();
    if (backend === "unknown" || backend === "basic_text") {
      return undefined;
    }
  }
  return sessionFile;
};
const electronAuthStorage = {
  getItem: (key: string): unknown =>
    (protectedSession() ?? volatileSession).getItem(key),
  setItem: (key: string, value: unknown): void => {
    (protectedSession() ?? volatileSession).setItem(key, value);
  },
};

// Read the marker first so signed-out launches never prompt for keychain access.
export const canRestoreSession = () =>
  sessionFile?.getItem("signedIn") === true && protectedSession() !== undefined;
export const rememberSession = (signedIn: boolean) => {
  sessionFile?.setItem(
    "signedIn",
    signedIn && protectedSession() !== undefined
  );
};

const electronAuthClient = createAuthClient({
  baseURL: APP_URL,
  plugins: [
    electronClient({
      callbackPath: ELECTRON_AUTH_CALLBACK_PATH,
      clientID: ELECTRON_AUTH_CLIENT_ID,
      // The server namespaces core session cookies in local development.
      cookiePrefix: [ELECTRON_AUTH_COOKIE_PREFIX, "chatjs-dev-"],
      protocol: {
        scheme: APP_SCHEME,
      },
      signInURL: `${APP_URL}/device-login`,
      storage: electronAuthStorage,
    }),
  ],
});

export { electronAuthClient };
