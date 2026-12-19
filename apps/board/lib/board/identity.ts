import { projectName } from "../project.ts";
import {
  agentProfile,
  boardWorkerSecret,
  usesBoardServiceAuth,
} from "../local-board.ts";

/** The project handle and @agent both identify the worker’s dedicated profile. */
export const NAME = projectName();

/** This deployment's own origin: its URL on Vercel, the dev server's locally. Not `PORT` under eve, whose dev process has its own. */
export const ORIGIN =
  !usesBoardServiceAuth() && (process.env.VERCEL_URL ?? "") !== ""
    ? `https://${process.env.VERCEL_URL}`
    : (process.env.APP_URL ?? `http://127.0.0.1:${process.env.PORT ?? 3229}`);

/**
 * This deployment's OIDC token on Vercel, and none on your machine. It's what the deployment calls
 * itself with: Deployment Protection's Trusted Sources let a project reach its own environment with
 * it, in `x-vercel-trusted-oidc-idp-token`, and no other.
 */
export const ownToken = async (): Promise<string | null> => {
  if (usesBoardServiceAuth()) {
    return process.env.BOARD_SECRET ?? null;
  }
  if ((process.env.VERCEL_URL ?? "") === "") {
    return null;
  }
  const { getVercelOidcToken } = await import("@vercel/oidc");
  return await getVercelOidcToken();
};

export const wakeToken = async () =>
  usesBoardServiceAuth() ? (boardWorkerSecret() ?? null) : await ownToken();

export const boardInternalOrigin = () =>
  (process.env.BOARD_ORIGIN ?? "") || ORIGIN;

interface Author {
  principal: string;
  profile: string | null;
}

/** The watcher's ID (`service.ts` names its watcher by it), which the board has it write under. */
export const WATCHER = "wake";

// Each member uses a distinct m-… profile. A webhook or workspace member
// using this deployment's principal must not be mistaken for the agent.
const agentProfiles = (
  env: Record<string, string | undefined> = process.env
): ReadonlySet<string | null> =>
  new Set([
    null,
    agentProfile,
    ...(env.BOARD_PROFILE !== undefined && env.BOARD_PROFILE !== ""
      ? [env.BOARD_PROFILE.toLowerCase()]
      : []),
  ]);

export const byAgent = (
  by: Author,
  principal: string,
  profiles: ReadonlySet<string | null> = agentProfiles()
): boolean =>
  by.principal === principal &&
  profiles.has(by.profile === null ? null : by.profile.toLowerCase());
