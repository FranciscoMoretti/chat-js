import { z } from "zod";
import { createHash } from "node:crypto";

type Env = Record<string, string | undefined>;

export type Project = { team: string; name: string; id?: string } | null;

/** The project a Vercel OIDC token names: its team's slug and its own name, or null when it doesn't read as one. */
export const projectOf = (jwt: string): Project => {
  try {
    const { owner, project, project_id } = z
      .object({
        owner: z.string(),
        project: z.string(),
        project_id: z.unknown(),
      })
      .parse(
        JSON.parse(Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString())
      );
    return {
      team: owner,
      name: project,
      id: typeof project_id === "string" ? project_id : undefined,
    };
  } catch {
    return null;
  }
};

/** Where a project's environment variables are kept in Vercel's dashboard: null when the project isn't known. */
export const envVarsPage = (project: Project): string | null =>
  project
    ? `https://vercel.com/${project.team}/${project.name}/settings/environment-variables`
    : null;

/**
 * This factory's name on its team: its Vercel project's. What a team keeps one of per name is named
 * for it (the Connect connectors, the Slack channel), so a team's second factory gets its own.
 * Vercel sets the name on a deployment; a dev server reads it from the token `vercel env pull` wrote.
 */
export const projectName = (env: Env = process.env): string =>
  (env.VERCEL_PROJECT_NAME ?? "") ||
  (projectOf(env.VERCEL_OIDC_TOKEN ?? "")?.name ?? "") ||
  "factory";

/** The watcher and agent grants share this namespace. A linked project keeps it after a rename.
 * Unlinked local demos keep the readable fixture name on their own local Board.
 */
export const channel = (name?: string, env: Env = process.env): string => {
  const linked = projectOf(env.VERCEL_OIDC_TOKEN ?? "");
  const projectId = (env.VERCEL_PROJECT_ID ?? "") || linked?.id;
  const fallbackName = (env.VERCEL_PROJECT_NAME ?? "") || linked?.name;
  const namespace =
    env.FACTORY_LOCAL_BOARD === "1" && env.VERCEL !== "1"
      ? undefined
      : (projectId ?? "") || fallbackName;
  const home =
    namespace !== undefined && namespace !== ""
      ? `project-${createHash("sha256").update(namespace).digest("hex").slice(0, 32)}`
      : "project-factory";
  return name !== undefined && name !== "" ? `${home}/${name}` : home;
};

/**
 * A Slack channel named for the project, with `suffix` after its name. Slack takes less than Vercel
 * does: lowercase letters, digits, `-` and `_`, 80 characters at most. So a `.` becomes a `-`, and a
 * long name is cut to fit.
 */
export const slackChannel = (
  suffix: string,
  env: Env = process.env
): string => {
  const name = projectName(env)
    .toLowerCase()
    .replaceAll(/[^a-z0-9_-]/gu, "-");
  return `#${name.slice(0, 80 - suffix.length)}${suffix}`;
};
