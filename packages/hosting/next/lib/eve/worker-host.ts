import project from "../../package.json" with { type: "json" };

// Read the same application setting in Next, the server and deployment scripts.
const settings = project.chatjs;
export const connectAgent =
  "connectAgent" in settings && settings.connectAgent === true;

export const workerOrigin = (origin: string, env = process.env) => {
  if (!connectAgent) {
    return origin;
  }
  const target = URL.parse(env.EVE_INTERNAL_ORIGIN ?? "");
  if (
    !target ||
    target.origin !== URL.parse(origin)?.origin ||
    target.origin === URL.parse(env.APP_URL ?? "")?.origin ||
    [env.VERCEL_URL, env.VERCEL_BRANCH_URL].some(
      (host) => Boolean(host) && target.origin === `https://${host}`
    )
  ) {
    throw new Error("Set EVE_INTERNAL_ORIGIN to the separate worker origin.");
  }
  return target.origin;
};
