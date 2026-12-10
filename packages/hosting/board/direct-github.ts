import { sign } from "node:crypto";
import { createGitHubAdapter } from "@chat-adapter/github";

const present = (value: string | undefined): value is string =>
  value !== undefined && value !== "";

const encoded = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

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

export const directGitHubAdapter = (
  config: NonNullable<ReturnType<typeof directGitHubConfig>>
) => {
  const { slug, ...credentials } = config;
  return createGitHubAdapter({ ...credentials, userName: `${slug}[bot]` });
};

/** Request a short-lived token for a single already-authorized repository. */
export const directGitHubToken = async (
  config: NonNullable<ReturnType<typeof directGitHubConfig>>,
  repo: string,
  permission: "read" | "write",
  request: typeof fetch = fetch
) => {
  const { appId, installationId, privateKey } = config;
  const now = Math.floor(Date.now() / 1000);
  const claims = `${encoded({ alg: "RS256", typ: "JWT" })}.${encoded({ iss: appId, iat: now - 60, exp: now + 540 })}`;
  const jwt = `${claims}.${sign("RSA-SHA256", Buffer.from(claims), privateKey).toString("base64url")}`;
  const response = await request(
    `https://api.github.com/app/installations/${installationId}/access_tokens`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${jwt}`,
        accept: "application/vnd.github+json",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        repositories: [repo.split("/")[1]],
        permissions: { issues: permission },
      }),
      signal: AbortSignal.timeout(15_000),
    }
  );
  const body: unknown = await response.json().catch(() => null);
  if (
    !response.ok ||
    typeof body !== "object" ||
    body === null ||
    !("token" in body) ||
    typeof body.token !== "string" ||
    body.token === ""
  ) {
    throw new Error(
      `GitHub installation token request failed (${response.status}).`
    );
  }
  return body.token;
};
