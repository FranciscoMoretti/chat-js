import type { GitHubProvider } from "@vercel/board/sync-github";
import { github, repos } from "@vercel/board/sync-github";
import { createGitHubAdapter } from "@chat-adapter/github";

const present = (value: string | undefined): value is string =>
  value !== undefined && value !== "";

export const directGitHubConfig = (env = process.env) => {
  const appId = env.FACTORY_GITHUB_APP_ID?.trim();
  const installationId = Number(env.FACTORY_GITHUB_INSTALLATION_ID);
  const privateKey = env.FACTORY_GITHUB_PRIVATE_KEY?.replaceAll(
    "\\n",
    "\n"
  ).trim();
  const webhookSecret = env.FACTORY_GITHUB_WEBHOOK_SECRET?.trim();
  const slug = env.FACTORY_GITHUB_APP_SLUG?.trim();
  if (
    !present(appId) ||
    !Number.isSafeInteger(installationId) ||
    installationId < 1 ||
    !present(privateKey) ||
    !present(webhookSecret) ||
    !present(slug)
  ) {
    return null;
  }
  return { appId, installationId, privateKey, webhookSecret, slug };
};

const directGitHubAdapter = (
  config: NonNullable<ReturnType<typeof directGitHubConfig>>
) => {
  const { slug, ...credentials } = config;
  return createGitHubAdapter({ ...credentials, userName: `${slug}[bot]` });
};

export const createGitHubSync = (options: {
  mode: "managed" | "self-hosted" | "preview";
  connector: string;
  repositories: (
    login: () => Promise<string | null>
  ) => Parameters<typeof repos>[0];
  githubLogin: () => Promise<string | null>;
}): Record<string, GitHubProvider> => {
  if (options.mode === "preview") {
    return {};
  }
  if (options.mode === "managed") {
    return {
      github: github(
        options.connector,
        repos(options.repositories(options.githubLogin))
      ),
    };
  }
  const config = directGitHubConfig();
  if (!config) {
    return {};
  }
  return {
    github: github(
      { adapter: directGitHubAdapter(config) },
      repos(
        options.repositories(
          async () => await Promise.resolve(`${config.slug}[bot]`)
        )
      )
    ),
  };
};
