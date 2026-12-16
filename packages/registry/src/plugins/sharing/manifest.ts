import { definePluginItem } from "../define-item";

export const sharingItem = definePluginItem(
  {
    name: "sharing",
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
    dependencies: [
      "@tanstack/react-query",
      "@trpc/server",
      "drizzle-orm",
      "lucide-react",
      "sonner",
    ],
    description: "Share read-only conversations with revocable public access",
  },
  {
    uiBase: "base",
  }
);
