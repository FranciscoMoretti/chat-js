"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import type { RefObject, ChangeEvent } from "react";

/** Scope drop and paste to one composer, even with a channel and thread open. */
export const useAttachmentPicker = ({
  target,
  disabled,
  onFiles,
}: {
  readonly target: RefObject<HTMLElement | null>;
  readonly disabled: boolean;
  readonly onFiles: (files: readonly File[]) => void | Promise<void>;
}) => {
  const input = useRef<HTMLInputElement>(null);
  const submit = (files: readonly File[]): void => {
    if (!disabled && files.length > 0) {
      void onFiles(files);
    }
  };
  const drag = useEffectEvent((event: DragEvent) => {
    if (event.dataTransfer?.types.includes("Files") === true) {
      event.preventDefault();
      if (disabled) {
        event.dataTransfer.dropEffect = "none";
      }
    }
  });
  const drop = useEffectEvent((event: DragEvent) => {
    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      submit([...files]);
    }
  });
  const paste = useEffectEvent((event: ClipboardEvent) => {
    const files = event.clipboardData?.files;
    if (!disabled && files && files.length > 0) {
      event.preventDefault();
      event.stopPropagation();
      submit([...files]);
    }
  });
  useEffect(() => {
    const node = target.current;
    const controller = new AbortController();
    const { signal } = controller;
    node?.addEventListener("dragover", drag, { signal });
    node?.addEventListener("drop", drop, { signal });
    node?.addEventListener("paste", paste, { signal, capture: true });
    return () => {
      controller.abort();
    };
  }, [target]);
  return {
    inputProps: {
      "aria-label": "Attach files",
      className: "hidden",
      disabled,
      multiple: true,
      ref: input,
      type: "file",
      onChange: (event: ChangeEvent<HTMLInputElement>): void => {
        const files = [...(event.currentTarget.files ?? [])];
        event.currentTarget.value = "";
        submit(files);
      },
    },
    open: (accept: string, capture?: "user" | "environment"): void => {
      if (disabled || !input.current) {
        return;
      }
      input.current.accept = accept;
      if (capture) {
        input.current.capture = capture;
      } else {
        input.current.removeAttribute("capture");
      }
      input.current.click();
    },
  };
};
