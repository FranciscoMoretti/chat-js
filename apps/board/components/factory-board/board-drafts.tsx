"use client";

import { createContext, use, useMemo, useState } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";

interface Draft {
  text: string;
  files: File[];
  mentions: Map<string, string>;
  task: boolean;
  scheduling: boolean;
  sendAt: string;
  boardOnly: boolean;
  busy: boolean;
  error?: string;
  attempt?: { id: string; uploaded: Map<File, string> };
}

const empty: Draft = {
  text: "",
  files: [],
  mentions: new Map(),
  task: false,
  scheduling: false,
  sendAt: "",
  boardOnly: false,
  busy: false,
};

type Drafts = Map<string, Draft>;
const DraftContext = createContext<
  [Drafts, Dispatch<SetStateAction<Drafts>>] | null
>(null);

// Scope drafts, local files and retry IDs to the signed-in Board session.
// A navigation can unmount the composer while uploads are still in flight.
export const BoardDrafts = ({ children }: { children: ReactNode }) => {
  const [drafts, setDrafts] = useState<Drafts>(() => new Map());
  const value = useMemo<[Drafts, typeof setDrafts]>(
    () => [drafts, setDrafts],
    [drafts]
  );
  return <DraftContext value={value}>{children}</DraftContext>;
};

export const useBoardDraft = (channel: string, thread?: string) => {
  const context = use(DraftContext);
  if (!context) {
    throw new Error("BoardComposer requires BoardDrafts.");
  }
  const [drafts, setDrafts] = context;
  const key = JSON.stringify([channel, thread]);
  const update = (changes?: Partial<Draft>) => {
    setDrafts((current) => {
      const next = new Map(current);
      if (changes) {
        next.set(key, { ...(current.get(key) ?? empty), ...changes });
      } else {
        next.delete(key);
      }
      return next;
    });
  };
  const edit = (changes: Partial<Draft>) => {
    update({ attempt: undefined, error: undefined, ...changes });
  };
  return { draft: drafts.get(key) ?? empty, edit, update };
};
