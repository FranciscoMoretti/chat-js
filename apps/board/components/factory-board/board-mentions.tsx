"use client";

import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import type { BoardMember } from "../../lib/workspace/member";
import { mentionAt, mentionLabel } from "../../lib/workspace/mentions";
import { useBoardMembers } from "./use-board-view";
import type { FactoryBoardClient } from "./board-client";

export const useBoardMentions = (
  board: FactoryBoardClient,
  text: string,
  selected: ReadonlyMap<string, string>,
  onChange: (text: string, mentions?: Map<string, string>) => void
) => {
  const editor = useRef<HTMLTextAreaElement>(null);
  const [search, setSearch] = useState<ReturnType<typeof mentionAt>>();
  const [index, setIndex] = useState(0);
  const members = useBoardMembers(board);
  const options = search
    ? members
        .filter(
          (member) =>
            member.name.toLowerCase().includes(search.query) ||
            member.handle.includes(search.query)
        )
        .slice(0, 6)
    : [];

  const select = (member: BoardMember) => {
    if (!search) {
      return;
    }
    const names = new Map(selected);
    const alias = mentionLabel(member);
    let key = alias;
    let suffix = 1;
    while (
      (names.has(key) && names.get(key) !== member.actor) ||
      (key === "agent" && member.kind !== "agent")
    ) {
      suffix += 1;
      key = `${alias}-${suffix}`;
    }
    if (member.kind === "person") {
      names.set(key, member.actor);
    }
    const before = `${text.slice(0, search.start)}@${key} `;
    onChange(before + text.slice(search.end), names);
    setSearch(undefined);
    requestAnimationFrame(() => {
      editor.current?.focus();
      editor.current?.setSelectionRange(before.length, before.length);
    });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || event.shiftKey) {
      return;
    }
    const { key } = event;
    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      setIndex(
        (index + (key === "ArrowDown" ? 1 : -1) + options.length) %
          options.length
      );
    } else if (key === "Enter" || key === "Tab") {
      event.preventDefault();
      select(options[index] ?? options[0]);
    } else {
      if (key === "Escape") {
        event.preventDefault();
      }
      setSearch(undefined);
    }
  };
  return {
    editor,
    close: () => {
      setSearch(undefined);
    },
    change: (next: string) => {
      onChange(next);
      setSearch(mentionAt(next, editor.current?.selectionStart ?? next.length));
      setIndex(0);
    },
    onKeyDown: options.length > 0 ? onKeyDown : undefined,
    menu: options.length > 0 && (
      <div
        className="bg-popover text-popover-foreground absolute inset-x-4 bottom-full z-10 rounded-xl border p-1 shadow-md"
        role="listbox"
        aria-label="Mention a member"
      >
        {options.map((person, i) => (
          <Button
            type="button"
            key={person.actor}
            role="option"
            aria-selected={i === index}
            className="w-full justify-start"
            variant={i === index ? "secondary" : "ghost"}
            onMouseDown={(event) => {
              event.preventDefault();
            }}
            onClick={() => {
              select(person);
            }}
          >
            <span className="truncate">{person.name}</span>
            <span className="text-muted-foreground truncate text-xs">
              @{mentionLabel(person)}
            </span>
          </Button>
        ))}
      </div>
    ),
  };
};
