// Explicit feature boundaries. The unsuffixed file is the reference app's native
// Base implementation; selection replaces its content at the identical target.
// These are source addresses, never heuristics for translating behavior.
import type { UiBase } from "./ui-bases";

type UiImplementation = Readonly<{
  target: string;
  source: string;
  radix?: string;
  "ui-sdk"?: string;
}>;

export const uiImplementations: readonly UiImplementation[] = [
  {
    target: "components/editable-bubble.tsx",
    source: "apps/chat/components/editable-bubble.tsx",
    radix: "apps/chat/components/editable-bubble.radix.tsx",
  },
  {
    target: "components/composer/tool-menu-item.tsx",
    source: "apps/chat/components/composer/tool-menu-item.tsx",
    radix: "apps/chat/components/composer/tool-menu-item.radix.tsx",
    "ui-sdk": "apps/chat/components/composer/tool-menu-item.ui-sdk.tsx",
  },
  {
    target: "chatjs/plugins/search/search-surface.tsx",
    source:
      "packages/registry/src/plugins/search/integrations/conversation/search-surface.tsx",
    radix:
      "packages/registry/src/plugins/search/integrations/conversation/search-surface.radix.tsx",
    "ui-sdk":
      "packages/registry/src/plugins/search/integrations/conversation/search-surface.ui-sdk.tsx",
  },
  {
    target: "chatjs/ui/search/search-command.tsx",
    source: "packages/registry/src/ui/search/search-command.tsx",
    "ui-sdk": "packages/registry/src/ui/search/search-command.ui-sdk.tsx",
  },
  {
    target: "chatjs/plugins/sharing/ui/share-menu-surface.tsx",
    source:
      "packages/registry/src/plugins/sharing/src/ui/share-menu-surface.tsx",
    radix:
      "packages/registry/src/plugins/sharing/src/ui/share-menu-surface.radix.tsx",
    "ui-sdk":
      "packages/registry/src/plugins/sharing/src/ui/share-menu-surface.ui-sdk.tsx",
  },
  {
    target: "chatjs/plugins/projects/ui/move-menu-item.tsx",
    source: "packages/registry/src/plugins/projects/src/ui/move-menu-item.tsx",
    radix:
      "packages/registry/src/plugins/projects/src/ui/move-menu-item.radix.tsx",
    "ui-sdk":
      "packages/registry/src/plugins/projects/src/ui/move-menu-item.ui-sdk.tsx",
  },
  {
    target: "chatjs/plugins/mcp/connector-menu-item.tsx",
    source: "packages/registry/src/plugins/mcp/src/connector-menu-item.tsx",
    radix:
      "packages/registry/src/plugins/mcp/src/connector-menu-item.radix.tsx",
    "ui-sdk":
      "packages/registry/src/plugins/mcp/src/connector-menu-item.ui-sdk.tsx",
  },
  {
    target: "components/hint.tsx",
    source: "apps/chat/components/hint.tsx",
    radix: "apps/chat/components/hint.radix.tsx",
  },
  {
    target: "components/menu-button.tsx",
    source: "apps/chat/components/menu-button.tsx",
    radix: "apps/chat/components/menu-button.radix.tsx",
  },
  {
    target: "chatjs/ui/popover-button.tsx",
    source: "packages/registry/src/ui/popover-button.tsx",
    radix: "packages/registry/src/ui/popover-button.radix.tsx",
  },
  {
    target: "chatjs/plugins/mcp/ui/disclosure-button.tsx",
    source: "packages/registry/src/plugins/mcp/src/ui/disclosure-button.tsx",
    radix:
      "packages/registry/src/plugins/mcp/src/ui/disclosure-button.radix.tsx",
  },
  {
    target: "chatjs/plugins/sharing/ui/dialog-button.tsx",
    source: "packages/registry/src/plugins/sharing/src/ui/dialog-button.tsx",
    radix:
      "packages/registry/src/plugins/sharing/src/ui/dialog-button.radix.tsx",
  },
  {
    target: "components/navigation-links.tsx",
    source: "packages/ui/next/components/navigation-links.tsx",
    radix: "packages/ui/next/components/navigation-links.radix.tsx",
  },
  {
    target: "components/sidebar-menus.tsx",
    source: "packages/ui/next/components/sidebar-menus.tsx",
    radix: "packages/ui/next/components/sidebar-menus.radix.tsx",
  },
  {
    target: "components/attachment-preview-trigger.tsx",
    source: "apps/chat/components/attachment-preview-trigger.tsx",
    radix: "apps/chat/components/attachment-preview-trigger.radix.tsx",
  },
  {
    target: "providers/ui-direction.tsx",
    source: "packages/ui/next/providers/ui-direction.tsx",
    radix: "packages/ui/next/providers/ui-direction.radix.tsx",
    "ui-sdk": "packages/ui/next/providers/ui-direction.ui-sdk.tsx",
  },
  {
    target: "chatjs/plugins/mcp/ui/transport-select.tsx",
    source: "packages/registry/src/plugins/mcp/src/ui/transport-select.tsx",
    radix:
      "packages/registry/src/plugins/mcp/src/ui/transport-select.radix.tsx",
  },
];

export const uiSourcePath = (entry: UiImplementation, base: UiBase): string =>
  base === "base" ? entry.source : (entry[base] ?? entry.source);

/** Resolve the complete batch before callers publish any source. */
export const selectUiSources = async (
  sources: ReadonlyMap<string, string>,
  base: UiBase,
  readSource: (file: string) => Promise<string>
): Promise<Map<string, string>> =>
  new Map(
    await Promise.all(
      [...sources].map(async ([target, source]) => {
        const implementation = uiImplementations.find(
          (entry) => entry.target === target
        );
        if (!implementation) {
          return [target, source] as const;
        }
        const variants = await Promise.all(
          (["radix", "ui-sdk"] as const).map(async (variant) => {
            const file = implementation[variant];
            if (file === undefined) {
              return [variant, source] as const;
            }
            try {
              return [variant, await readSource(file)] as const;
            } catch (error) {
              const name = variant === "radix" ? "Radix" : "UI SDK";
              throw new Error(
                `Missing native ${name} implementation for ${target}: ${file}`,
                { cause: error }
              );
            }
          })
        );
        if (!source.trim() || variants.some(([, content]) => !content.trim())) {
          throw new Error(`Empty native implementation for ${target}`);
        }
        return [
          target,
          variants.find(([variant]) => variant === base)?.[1] ?? source,
        ] as const;
      })
    )
  );
