"use client";

import type { ReactElement, Ref } from "react";
import { Command, CommandInput } from "@/components/ui/command";

export const SearchCommand = ({
  children,
  inputRef,
  query,
  onQueryChange,
}: {
  readonly children: (input: ReactElement) => ReactElement;
  readonly inputRef: Ref<HTMLInputElement>;
  readonly query: string;
  readonly onClose: () => void;
  readonly onQueryChange: (query: string) => void;
}) => (
  <Command
    shouldFilter={false}
    className="**:data-[slot=command-input-wrapper]:h-12"
  >
    {children(
      <CommandInput
        ref={inputRef}
        aria-label="Search conversations"
        className="min-w-0"
        placeholder="Search titles and messages…"
        value={query}
        onValueChange={onQueryChange}
        maxLength={255}
      />
    )}
  </Command>
);
