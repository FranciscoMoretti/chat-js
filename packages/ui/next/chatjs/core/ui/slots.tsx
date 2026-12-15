"use client";

import { createContext, createElement, useContext, useMemo } from "react";
import type { ComponentType, Context, ReactNode } from "react";

import type { PluginConfig } from "streamdown";

type MarkdownPlugins = Pick<PluginConfig, "math" | "mermaid">;

interface SlotBinding {
  readonly slot: object;
  readonly View: ComponentType;
}
export interface UiPlugin {
  readonly id: string;
  readonly streamdown?: MarkdownPlugins;
  readonly slots: readonly SlotBinding[];
}
interface InstalledSlotBinding extends SlotBinding {
  readonly key: string;
}
const Bindings = createContext<{
  readonly slots: ReadonlyMap<object, readonly InstalledSlotBinding[]>;
  readonly streamdown: MarkdownPlugins;
}>({ slots: new Map(), streamdown: {} });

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
    const seen = new Set<string>();
    for (const plugin of plugins) {
      if (seen.has(plugin.id)) {
        throw new Error(`Duplicate UI plugin: ${plugin.id}`);
      }
      seen.add(plugin.id);
      Object.assign(streamdown, plugin.streamdown);
      for (const [index, binding] of plugin.slots.entries()) {
        const entries = resolved.get(binding.slot) ?? [];
        entries.push({ ...binding, key: `${plugin.id}:${index}` });
        resolved.set(binding.slot, entries);
      }
    }
    return { slots: resolved, streamdown };
  }, [plugins]);
  return <Bindings value={registry}>{children}</Bindings>;
};
