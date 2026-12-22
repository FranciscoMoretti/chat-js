import { applications } from "../../../packages/registry/applications";

export const interfaceLabel = (id: keyof typeof applications) =>
  applications[id].label;

export type { HostingTarget } from "../../../packages/registry/infrastructure";
export const hostingChoices = {
  vercel: {
    label: "Vercel",
    caption: "Managed deployment",
    icon: "setup/vercel",
  },
  "self-hosted": {
    label: "Self-hosted",
    caption: "Your Node server",
    icon: "monitor",
  },
} as const;
