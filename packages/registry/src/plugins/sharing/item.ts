import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  id: "sharing",
  title: "Sharing",
  description: "Share read-only conversations with revocable public access",
  dependencies: [
    "@tanstack/react-query",
    "@trpc/server",
    "lucide-react",
    "sonner",
  ],
  registryDependencies: [
    "@chatjs/popover-button",
    "@chatjs/chat-transcript",
    "breadcrumb",
    "button",
    "dialog",
    "dropdown-menu",
    "message-scroller",
    "popover",
    "tooltip",
  ],
  uiBase: "base",
  requiresApp: "chat",
});
