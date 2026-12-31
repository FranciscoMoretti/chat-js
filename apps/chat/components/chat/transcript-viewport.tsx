"use client";

import type { ReactNode } from "react";
import {
  MessageScroller,
  MessageScrollerProvider,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerButton,
} from "@/components/ui/message-scroller";

export const TranscriptViewport = ({
  children,
  preserveScrollOnPrepend = false,
}: {
  readonly children: ReactNode;
  readonly preserveScrollOnPrepend?: boolean;
}) => (
  <MessageScrollerProvider autoScroll>
    <MessageScroller className="flex-1 overflow-clip">
      <MessageScrollerViewport
        preserveScrollOnPrepend={preserveScrollOnPrepend}
      >
        <MessageScrollerContent className="mx-auto w-full max-w-3xl p-4">
          {children}
        </MessageScrollerContent>
      </MessageScrollerViewport>
      <MessageScrollerButton />
    </MessageScroller>
  </MessageScrollerProvider>
);
