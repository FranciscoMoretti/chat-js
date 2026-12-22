import { definePluginItem } from "../define-item";

export const projectsItem = definePluginItem(
  {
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
    name: "projects",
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
    description: "Projects, chat organization, and shared project instructions",
  },
  {
    requiresApp: "chat",
    uiBase: "base",
    databaseSchemas: ["chatjs/plugins/projects/db/project-schema.ts"],
  }
);
export const projectsDefinition = projectsItem.meta.chatjs;
