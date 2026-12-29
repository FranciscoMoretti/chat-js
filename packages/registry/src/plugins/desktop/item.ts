import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Desktop",
  description:
    "Electron authentication, browser handoff and renderer integration",
  dependencies: [
    "@better-auth/electron@1.7.32",
    "better-auth@1.7.32",
    "lucide-react",
    "sonner",
  ],
  registryDependencies: ["@chatjs/electron-protocol"],
  icon: "setup/electron",
  uiBase: "base",
  requiresCapabilities: ["desktop"],
});
