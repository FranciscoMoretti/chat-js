"use client";

import React from "react";
import type { JSX as ReactJSX } from "react";
import { MessageSiblingsView } from "@/components/message-siblings-view";
import { useLogicalChat } from "./eve-logical-context";

export const EveLogicalVersions = ({
  branchId,
  messageId,
  disabled,
}: {
  readonly branchId: string;
  readonly messageId: string;
  readonly disabled: boolean;
}): ReactJSX.Element => {
  const { controller } = useLogicalChat();
  const { items, index } = controller.versions(branchId, messageId);
  const select = (offset: number): void => {
    const version = items.at(index + offset);
    if (!disabled && index + offset >= 0 && version) {
      controller.selectVersion(version);
    }
  };
  return (
    <MessageSiblingsView
      count={items.length}
      index={Math.max(0, index)}
      disabled={disabled}
      onNext={() => {
        select(1);
      }}
      onPrevious={() => {
        select(-1);
      }}
    />
  );
};
