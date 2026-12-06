"use client";

import { cloneElement, createContext, useContext } from "react";
import type { ComponentType, ReactElement, ReactNode } from "react";
import type { UiBase } from "../../../../packages/registry/ui-bases";

export const PreviewUiLibraryContext = createContext<UiBase>("base");

export const previewPrimitive = <Props extends object>(
  Base: ComponentType<Props>,
  Radix: ComponentType<Props>,
  UiSdk: ComponentType<Props> = Base
) =>
  function PreviewPrimitive(props: Props) {
    const library = useContext(PreviewUiLibraryContext);
    const Primitive = { base: Base, radix: Radix, "ui-sdk": UiSdk }[library];
    return <Primitive {...props} />;
  };

// Chat's shared source composes triggers with the Base UI element prop.
// Radix delegates those same props through its native Slot.
export const previewSlot = <Props extends object>(
  Base: ComponentType<
    Props & {
      children?: ReactNode;
      render?: ReactElement<{ children?: ReactNode }>;
    }
  >,
  Radix: ComponentType<Props & { children?: ReactNode; asChild?: boolean }>,
  UiSdk = Base
) =>
  function PreviewSlot(
    props: Props & {
      readonly children?: ReactNode;
      readonly render?: ReactElement<{ children?: ReactNode }>;
      readonly asChild?: boolean;
    }
  ) {
    const library = useContext(PreviewUiLibraryContext);
    const { children, render, asChild } = props;
    if (library === "radix") {
      const nativeProps = {
        ...props,
        asChild: asChild ?? render !== undefined,
      };
      delete nativeProps.render;
      return (
        <Radix {...nativeProps}>
          {render
            ? // oxlint-disable-next-line react/no-clone-element -- Radix Slot needs the caller's render element and its composed children.
              cloneElement(render, undefined, children ?? render.props.children)
            : children}
        </Radix>
      );
    }
    const baseProps = { ...props, asChild };
    delete baseProps.asChild;
    const Primitive = library === "ui-sdk" ? UiSdk : Base;
    return <Primitive {...baseProps} />;
  };
