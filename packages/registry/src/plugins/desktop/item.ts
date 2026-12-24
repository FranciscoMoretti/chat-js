import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  id: "desktop",
  title: "Desktop",
  description:
    "Electron authentication, browser handoff and renderer integration",
  dependencies: [
    "@better-auth/electron@1.6.2",
    "better-auth@1.6.2",
    "lucide-react",
    "sonner",
  ],
  registryDependencies: ["@chatjs/electron-protocol"],
  icon: "setup/electron",
  uiBase: "base",
  requiresCapabilities: ["desktop"],
});
