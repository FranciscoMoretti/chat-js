const provider = (enabledByDefault: boolean, id: string, secret: string) => ({
  enabledByDefault,
  options: [[id, secret]],
  description: `${id} + ${secret}`,
});

export const authProviders = {
  github: provider(true, "AUTH_GITHUB_ID", "AUTH_GITHUB_SECRET"),
  google: provider(false, "AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET"),
  vercel: provider(false, "VERCEL_APP_CLIENT_ID", "VERCEL_APP_CLIENT_SECRET"),
};
