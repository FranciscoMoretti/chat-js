import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Projects",
  description: "Projects, chat organization, and shared project instructions",
  dependencies: [
    "@tanstack/react-query",
    "@trpc/client",
    "@trpc/server",
    "date-fns",
    "drizzle-orm",
    "lucide-react",
    "sonner",
    "uuid",
  ],
  registryDependencies: [
    "@chatjs/popover-button",
    "alert-dialog",
    "breadcrumb",
    "button",
    "dialog",
    "dropdown-menu",
    "empty",
    "input",
    "label",
    "popover",
    "separator",
    "sidebar",
    "textarea",
  ],
  uiBase: "base",
  requiresApp: "chat",
});
