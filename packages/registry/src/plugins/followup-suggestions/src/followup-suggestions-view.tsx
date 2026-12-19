"use client";

import {
  Suggestion,
  Suggestions,
} from "@/chatjs/plugins/followup-suggestions/suggestion";
import { PlusIcon } from "lucide-react";
import React from "react";

import type { JSX as ReactJSX } from "react";

import { cn } from "@/lib/utils";

export const FollowUpSuggestionsView = ({
  suggestions,
  className,
  onSelect,
  disabled = false,
  stacked = false,
}: {
  readonly suggestions: readonly string[];
  readonly className?: string;
  readonly onSelect: (suggestion: string) => void;
  readonly disabled?: boolean;
  readonly stacked?: boolean;
}): ReactJSX.Element | null => {
  if (suggestions.length === 0) {
    return null;
  }

  const List = stacked ? "div" : Suggestions;
  return (
    <fieldset
      aria-label="Related questions"
      className={cn("mt-2 mb-2 flex min-w-0 flex-col gap-2", className)}
    >
      <legend className="text-muted-foreground text-xs font-medium">
        Related
      </legend>
      <List className={stacked ? "flex flex-col gap-1" : "gap-1.5"}>
        {(() => {
          const seen = new Map<string, number>();
          return suggestions.map((suggestion) => {
            const count = seen.get(suggestion) ?? 0;
            seen.set(suggestion, count + 1);
            const key = count === 0 ? suggestion : `${suggestion}-${count}`;
            return (
              <Suggestion
                className={cn(
                  "text-muted-foreground hover:text-foreground h-7",
                  stacked &&
                    "h-auto justify-between gap-3 py-1.5 text-start [overflow-wrap:anywhere] whitespace-normal"
                )}
                disabled={disabled}
                key={key}
                onClick={onSelect}
                size="sm"
                suggestion={suggestion}
                type="button"
                variant="ghost"
              >
                {suggestion}
                <PlusIcon className="size-3 opacity-70" />
              </Suggestion>
            );
          });
        })()}
      </List>
    </fieldset>
  );
};
