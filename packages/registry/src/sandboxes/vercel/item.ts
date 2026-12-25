import { defineSandboxItem } from "../../../authoring";

export default defineSandboxItem({
  id: "vercel",
  title: "Vercel Sandbox",
  description: "Hosted sandbox with native Python and Node processes.",
  envRequirements: [
    {
      options: [
        ["VERCEL_OIDC_TOKEN"],
        ["VERCEL_TEAM_ID", "VERCEL_PROJECT_ID", "VERCEL_TOKEN"],
      ],
      runtimeAuth: "vercel-oidc",
    },
  ],
  persistent: true,
  runtimes: ["python", "javascript"],
});
