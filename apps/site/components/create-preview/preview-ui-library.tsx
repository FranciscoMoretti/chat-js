"use client";

import { cloneElement, createContext, useContext } from "react";
import type { ComponentType, ReactElement, ReactNode } from "react";

export type PreviewUiLibrary = "base" | "radix";

export const PreviewUiLibraryContext = createContext<PreviewUiLibrary>("base");

export const previewPrimitive = <Props extends object>(
  Base: ComponentType<Props>,
  Radix: ComponentType<Props>
) =>
  function PreviewPrimitive(props: Props) {
    const Primitive =
      useContext(PreviewUiLibraryContext) === "radix" ? Radix : Base;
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
  Radix: ComponentType<Props & { children?: ReactNode; asChild?: boolean }>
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
    return <Base {...baseProps} />;
  };
