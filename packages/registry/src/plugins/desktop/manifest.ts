import { definePluginItem } from "../define-item";

export const desktopItem = definePluginItem(
  {
    name: "desktop",
    icon: "setup/electron",
    description:
      "Electron authentication, browser handoff and renderer integration",
    registryDependencies: ["@chatjs/electron-protocol"],
    dependencies: [
      "@better-auth/electron@1.6.2",
      "better-auth@1.6.2",
      "lucide-react",
      "sonner",
    ],
  },
  {
    requiresCapabilities: ["desktop"],
    uiBase: "base",
  }
);
