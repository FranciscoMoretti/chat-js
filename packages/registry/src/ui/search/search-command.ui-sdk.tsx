"use client";

import type { KeyboardEvent, ReactElement, Ref } from "react";
import { Command, CommandInput } from "@/components/ui/command";

export const SearchCommand = ({
  children,
  inputRef,
  inputLabel = "Search conversations",
  placeholder = "Search titles and messages…",
  query,
  onQueryChange,
  onClose,
}: {
  readonly children: (input: ReactElement) => ReactElement;
  readonly inputLabel?: string;
  readonly placeholder?: string;
  readonly inputRef: Ref<HTMLInputElement>;
  readonly query: string;
  readonly onClose: () => void;
  readonly onQueryChange: (query: string) => void;
}) => (
  <Command
    filter={false}
    query={query}
    onQueryChange={onQueryChange}
    onKeyDownCapture={(event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === "Escape" && !event.nativeEvent.isComposing) {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    }}
    className="**:data-[slot=command-input-wrapper]:h-12"
  >
    {children(
      <CommandInput
        ref={inputRef}
        aria-label={inputLabel}
        className="min-w-0"
        placeholder={placeholder}
        maxLength={255}
      />
    )}
  </Command>
);
