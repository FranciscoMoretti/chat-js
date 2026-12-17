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
const electronAuthStorage = app.isPackaged
  ? storage({ configName: `session-${originKey}` })
  : memoryStorage();

// Keep only a boolean outside the SDK's encrypted storage. First launch and
// signed-out launches should never prompt to unlock an empty keychain.
export const canRestoreSession = () =>
  app.isPackaged && electronAuthStorage.getItem("signedIn") === true;
export const rememberSession = (signedIn: boolean) => {
  electronAuthStorage.setItem("signedIn", signedIn);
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
