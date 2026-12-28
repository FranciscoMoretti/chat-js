import branding from "../branding.json";
import { app } from "electron";
import { mkdirSync } from "node:fs";
import path from "node:path";

const ELECTRON_AUTH_CLIENT_ID = branding.auth.clientId;
const ELECTRON_AUTH_CALLBACK_PATH = branding.auth.callbackPath;
const ELECTRON_AUTH_COOKIE_PREFIX = branding.auth.cookiePrefix;

const APP_NAME = branding.appName;

// Preserve an explicitly configured profile across display-name changes before
// the auth client or Electron's single-instance lock reads userData.
if (
  app.isPackaged &&
  "profileName" in branding &&
  typeof branding.profileName === "string" &&
  !app.commandLine.hasSwitch("user-data-dir")
) {
  const profilePath = path.join(app.getPath("appData"), branding.profileName);
  mkdirSync(profilePath, { recursive: true });
  app.setPath("userData", profilePath);
}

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
