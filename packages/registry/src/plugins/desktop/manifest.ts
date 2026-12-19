import { definePluginItem } from "../define-item";

export const desktopItem = definePluginItem(
  {
    name: "desktop",
    title: "Electron desktop app",
    boardPreview: "desktop",
    icon: "setup/electron",
    description:
      "Open your app in a desktop window and sign in through your browser.",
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
