import { useEffect } from "react";
import type { BoardLocation } from "@/lib/board/client/location";
import type { UiPlugin } from "@/chatjs/core/ui/slots";
import {
  AgentReplyActions,
  BoardAttachmentControls,
  BoardChannelActions,
  BoardMessageActions,
  BoardThreadTitle,
} from "@/integrations/board/slots";
import type { BoardExampleRequest } from "./board-plugin-examples";

const inlineSlots = new Set<object>([
  AgentReplyActions.SlotProps,
  BoardAttachmentControls.SlotProps,
  BoardChannelActions.SlotProps,
  BoardMessageActions.SlotProps,
  BoardThreadTitle.SlotProps,
]);

// Mark contributions once, only in Create. Changing the highlight must never
// replace a plugin component or reset its state.
export const withPreviewTargets = (plugin: UiPlugin): UiPlugin => ({
  ...plugin,
  slots: plugin.slots.map((binding) => {
    const { slot, View } = binding;
    if (!inlineSlots.has(slot)) {
      return binding;
    }
    return {
      slot,
      View: () => (
        <span
          data-preview-plugin={plugin.id}
          className={
            slot === BoardThreadTitle.SlotProps
              ? "contents"
              : "inline-flex max-w-full flex-wrap items-center gap-1 empty:hidden"
          }
        >
          <View />
        </span>
      ),
    };
  }),
});

type HighlightRequest = BoardExampleRequest & { location?: BoardLocation };

const findTarget = ({ source, example, location }: HighlightRequest) => {
  const scope =
    example === "channel"
      ? document
      : document.querySelector('section[aria-label="Thread"]');
  if (
    location?.thread !== undefined &&
    !scope?.querySelector(`[data-message-id="${CSS.escape(location.thread)}"]`)
  ) {
    return null;
  }
  if (example === "math" || example === "diagram") {
    return scope?.querySelector(
      example === "math"
        ? ".katex-display"
        : '[data-streamdown="mermaid-block"]'
    );
  }
  const element = scope?.querySelector(
    `[data-preview-plugin="${CSS.escape(source)}"]`
  );
  return element?.classList.contains("contents") === true
    ? element.parentElement
    : element;
};

const highlightExample = (request: HighlightRequest) => {
  let target: Element | null | undefined;
  // The thread and its lazy renderers may arrive after navigation.
  const highlight = (watcher: MutationObserver) => {
    target = findTarget(request);
    if (target) {
      watcher.disconnect();
      target.scrollIntoView({ block: "nearest", inline: "nearest" });
      target.toggleAttribute("data-preview-highlight", true);
    }
  };
  const observer = new MutationObserver((_, watcher) => {
    highlight(watcher);
  });
  observer.observe(document.body, { subtree: true, childList: true });
  highlight(observer);
  const clear = () => {
    observer.disconnect();
    target?.toggleAttribute("data-preview-highlight", false);
  };
  const timeout = window.setTimeout(clear, 1500);
  return () => {
    window.clearTimeout(timeout);
    clear();
  };
};

export const usePreviewHighlight = (request: HighlightRequest | undefined) => {
  useEffect(
    () => (request?.location ? highlightExample(request) : undefined),
    [request]
  );
};
