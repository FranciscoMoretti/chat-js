"use client";

import { createContext, createElement, useContext, useMemo } from "react";
import type { ComponentType, Context, ReactNode } from "react";

import type { PluginConfig } from "streamdown";

type MarkdownPlugins = Pick<PluginConfig, "math" | "mermaid">;

interface ToolResultView {
  readonly title: string;
  readonly output: unknown;
}

type ToolResult = (name: string, value: unknown) => ToolResultView | undefined;

/** Project a validated dynamic tool result into the application's activity view. */
export const defineToolResult =
  <Output,>(
    schema: {
      readonly safeParse: (
        value: unknown
      ) => { success: true; data: Output } | { success: false };
    },
    present: (name: string, result: Output) => ToolResultView
  ): ToolResult =>
  (name, value) => {
    const result = schema.safeParse(value);
    return result.success ? present(name, result.data) : undefined;
  };

interface SlotBinding {
  readonly slot: object;
  readonly View: ComponentType;
}
export interface UiPlugin {
  readonly id: string;
  readonly streamdown?: MarkdownPlugins;
  readonly toolResults?: readonly ToolResult[];
  readonly slots: readonly SlotBinding[];
}
interface InstalledSlotBinding extends SlotBinding {
  readonly key: string;
}
const Bindings = createContext<{
  readonly slots: ReadonlyMap<object, readonly InstalledSlotBinding[]>;
  readonly streamdown: MarkdownPlugins;
  readonly toolResults: readonly ToolResult[];
}>({ slots: new Map(), streamdown: {}, toolResults: [] });

export const useToolResults = () => useContext(Bindings).toolResults;
export const useMarkdownPlugins = () => useContext(Bindings).streamdown;

/** App-owned items render after installed contributions, even without a provider. */
export const defineSlot = <Props extends object = Record<string, never>>(
  local: Readonly<Record<string, ComponentType<Props>>> = {}
) => {
  const items = Object.entries(local);
  const SlotProps = createContext<Props | null>(null);
  const useBindings = () => useContext(Bindings).slots.get(SlotProps) ?? [];
  const Slot = (props: Props) => {
    const entries = useBindings();
    return (
      <SlotProps value={props}>
        {entries.map(({ View, key }) => (
          <View key={key} />
        ))}
        {items.map(([name, Item]) => (
          <Item key={name} {...props} />
        ))}
      </SlotProps>
    );
  };
  const useHasContent = () => useBindings().length > 0 || items.length > 0;
  return Object.assign(Slot, { SlotProps, useHasContent });
};

/** Each slot's context identifies the mount and carries its typed props. */
export const slot = <Props extends object>(
  target: { readonly SlotProps: Context<Props | null> },
  Component: ComponentType<NoInfer<Props>>
): SlotBinding => {
  const View = () => {
    const props = useContext(target.SlotProps);
    if (props === null) {
      throw new Error("A bound component must render inside its slot.");
    }
    return createElement(Component, props);
  };
  return { slot: target.SlotProps, View };
};

export const definePlugin = <const Definition extends UiPlugin>(
  definition: Definition
): Definition => definition;

export const Plugins = ({
  plugins,
  children,
}: {
  readonly plugins: readonly UiPlugin[];
  readonly children: ReactNode;
}) => {
  const registry = useMemo(() => {
    const resolved = new Map<object, InstalledSlotBinding[]>();
    const streamdown: MarkdownPlugins = {};
    const owners = new Map<keyof MarkdownPlugins, string>();
    const seen = new Set<string>();
    for (const plugin of plugins) {
      if (seen.has(plugin.id)) {
        throw new Error(`Duplicate UI plugin: ${plugin.id}`);
      }
      seen.add(plugin.id);
      for (const kind of ["math", "mermaid"] as const) {
        if (plugin.streamdown?.[kind] === undefined) {
          continue;
        }
        const previous = owners.get(kind);
        if (previous !== undefined) {
          throw new Error(
            `Only one Markdown ${kind} provider is allowed. Both ${previous} and ${plugin.id} supply it.`
          );
        }
        owners.set(kind, plugin.id);
        Object.assign(streamdown, { [kind]: plugin.streamdown[kind] });
      }
      for (const [index, binding] of plugin.slots.entries()) {
        const entries = resolved.get(binding.slot) ?? [];
        entries.push({ ...binding, key: `${plugin.id}:${index}` });
        resolved.set(binding.slot, entries);
      }
    }
    return {
      slots: resolved,
      streamdown,
      toolResults: plugins.flatMap((plugin) => plugin.toolResults ?? []),
    };
  }, [plugins]);
  return <Bindings value={registry}>{children}</Bindings>;
};
