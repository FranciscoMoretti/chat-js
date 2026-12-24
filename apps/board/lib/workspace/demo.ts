// Deployment policy applies to every existing workspace. The database flag
// only records whether to seed examples during the first initialization.
export const isDemoDeployment = (
  env: Readonly<Record<string, string | undefined>> = process.env
) =>
  env.BOARD_DEMO === "1" ||
  URL.parse(env.APP_URL ?? "")?.hostname === "board.chatjs.dev";
