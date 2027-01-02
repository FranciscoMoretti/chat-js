interface Identity {
  readonly appName: string;
  readonly appPrefix: string;
  readonly appUrl?: string;
}

const validPrefix = (value: string) =>
  /^[a-z][a-z0-9-]*$/u.test(value) &&
  !/^(?:https?|file|data|blob|javascript|mailto|ftp|tel|shell)$/u.test(value);

const validateIdentity = (appName: string, appPrefix: string) => {
  if (
    !appName.trim() ||
    /[/\\:*?"<>|]/u.test(appName) ||
    /[\r\n]/u.test(appName) ||
    appName === "." ||
    appName === ".."
  ) {
    throw new Error("Choose a desktop app name that is safe as a filename.");
  }
  if (!validPrefix(appPrefix)) {
    throw new Error("Choose a unique lowercase appPrefix for desktop links.");
  }
};

const desktopOrigin = (origin = "http://localhost:3000") => {
  if (!URL.canParse(origin)) {
    throw new Error("Set a valid desktop URL.");
  }
  const url = new URL(origin);
  const local =
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !local) ||
    url.pathname !== "/" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "Use an HTTPS desktop origin without credentials, a path, query or fragment. HTTP is only supported on loopback."
    );
  }
  return { url, local };
};

// Resolve this at build time. A launch environment must never redirect an
// installed app's session or point its updater at another publisher.
export const distribution = (defaults: Identity, env: NodeJS.ProcessEnv) => {
  const appName = env.DESKTOP_APP_NAME ?? defaults.appName;
  const appPrefix = env.DESKTOP_APP_PREFIX ?? defaults.appPrefix;
  const profileName = env.DESKTOP_PROFILE_NAME;
  validateIdentity(appName, appPrefix);
  if (profileName !== undefined) {
    validateIdentity(profileName, appPrefix);
  }
  const { url, local } = desktopOrigin(env.DESKTOP_ORIGIN ?? defaults.appUrl);
  const updateRepository = env.DESKTOP_UPDATE_REPOSITORY;
  if (
    updateRepository !== undefined &&
    (local ||
      !/^[a-z\d][a-z\d-]*\/[\w.-]+$/iu.test(updateRepository) ||
      /\/(?:\.|\.\.)$/u.test(updateRepository))
  ) {
    throw new Error(
      "Desktop updates require HTTPS and a public GitHub owner/repository."
    );
  }
  return {
    appName,
    appPrefix,
    appUrl: url.origin,
    ...(profileName === undefined ? {} : { profileName }),
    ...(updateRepository === undefined ? {} : { updateRepository }),
  };
};
