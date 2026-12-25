import { nativeRenderers } from "@/chatjs/generated/installed-tool-ui";
import { installedToolUi } from "@/chatjs/generated/ui";
import type { ToolRendererRegistry } from "@/lib/ai/tool-renderer-registry";

const registered = installedToolUi satisfies ToolRendererRegistry;
export const ui = { ...registered, ...nativeRenderers };
