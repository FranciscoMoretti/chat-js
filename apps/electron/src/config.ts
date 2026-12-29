import branding from "../branding.json";
import { app } from "electron";
import { mkdirSync } from "node:fs";
import path from "node:path";

const ELECTRON_AUTH_CLIENT_ID = branding.auth.clientId;
const ELECTRON_AUTH_CALLBACK_PATH = branding.auth.callbackPath;
const ELECTRON_AUTH_COOKIE_PREFIX = branding.auth.cookiePrefix;

const APP_NAME = branding.appName;

// Run synchronously before loading the auth client or acquiring the app lock.
export const initializeDesktopProfile = (): void => {
  if (
    !app.isPackaged ||
    !("profileName" in branding) ||
    typeof branding.profileName !== "string"
  ) {
    return;
  }
  // Electron takes the macOS Keychain and Linux keyring lookup names from
  // the app name before ready. The UI restores APP_NAME as soon as it is ready.
  if (process.platform === "darwin" || process.platform === "linux") {
    app.setName(branding.profileName);
  }
  if (app.commandLine.hasSwitch("user-data-dir")) {
    return;
  }
  const profilePath = path.join(app.getPath("appData"), branding.profileName);
  mkdirSync(profilePath, { recursive: true });
  app.setPath("userData", profilePath);
};

const APP_SCHEME = branding.appPrefix;

const DEFAULT_DEV_APP_URL = "http://localhost:3000";
const APP_URL = app.isPackaged
  ? branding.appUrl
  : (process.env.ELECTRON_APP_URL ?? DEFAULT_DEV_APP_URL);
const UPDATE_REPOSITORY =
  app.isPackaged &&
  (process.platform === "darwin" || process.platform === "win32") &&
  "updateRepository" in branding &&
  typeof branding.updateRepository === "string"
    ? branding.updateRepository
    : undefined;

const WINDOW_DEFAULTS = {
  height: 800,
  minHeight: 600,
  minWidth: 800,
  width: 1280,
} as const;
export {
  APP_NAME,
  APP_SCHEME,
  APP_URL,
  WINDOW_DEFAULTS,
  UPDATE_REPOSITORY,
  ELECTRON_AUTH_CLIENT_ID,
  ELECTRON_AUTH_CALLBACK_PATH,
  ELECTRON_AUTH_COOKIE_PREFIX,
};
