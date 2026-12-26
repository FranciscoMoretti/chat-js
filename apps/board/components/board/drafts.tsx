"use client";

import { createContext, use, useEffect, useMemo, useState } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";

import { z } from "zod";
import type { TaskFields } from "../../lib/board/client/transport";

interface Draft {
  title?: string;
  destination?: string;
  fields?: TaskFields;
  labels?: string;
  every?: string;
  times?: number;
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
const prefix = "chatjs:board-drafts:";
const savedDrafts = z.array(
  z.tuple([
    z.string(),
    z.object({
      title: z.string().optional(),
      destination: z.string().optional(),
      text: z.string().max(10_000),
      mentions: z.array(z.tuple([z.string(), z.string()])),
      task: z.boolean(),
      boardOnly: z.boolean(),
      labels: z.string().optional(),
      scheduling: z.boolean(),
      sendAt: z.string(),
      every: z.string().optional(),
      times: z.number().optional(),
      fields: z
        .object({
          for: z.string().optional(),
          needs: z.array(z.string()).optional(),
        })
        .optional(),
    }),
  ])
);
const restore = (actor?: string): Drafts => {
  try {
    if (actor !== undefined) {
      const raw = sessionStorage.getItem(prefix + actor);
      if (raw !== null) {
        return new Map(
          savedDrafts
            .parse(JSON.parse(raw))
            .map(([key, item]) => [
              key,
              { ...empty, ...item, mentions: new Map(item.mentions) },
            ])
        );
      }
    }
  } catch {
    /* A malformed or disabled session store cannot prevent composition. */
  }
  return new Map();
};
export const clearBoardDrafts = () => {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(prefix)) {
        sessionStorage.removeItem(key);
      }
    }
  } catch {
    /* Storage is unavailable. */
  }
};
export const BoardDrafts = ({
  children,
  actor,
}: {
  children: ReactNode;
  actor?: string;
}) => {
  const [drafts, setDrafts] = useState<Drafts>(() => restore(actor));
  useEffect(() => {
    if (actor === undefined) {
      return;
    }
    try {
      const entries = [...drafts]
        .filter(([, draft]) => Boolean(draft.text) || Boolean(draft.title))
        .map(([key, draft]) => [
          key,
          { ...draft, mentions: [...draft.mentions] },
        ]);
      if (entries.length) {
        sessionStorage.setItem(
          prefix + actor,
          JSON.stringify(savedDrafts.parse(entries))
        );
      } else {
        sessionStorage.removeItem(prefix + actor);
      }
    } catch {
      /* Keep in-memory drafts if storage is disabled or full. */
    }
  }, [actor, drafts]);
  const value = useMemo<[Drafts, typeof setDrafts]>(
    () => [drafts, setDrafts],
    [drafts]
  );
  return <DraftContext value={value}>{children}</DraftContext>;
};

export const useBoardDraft = (channel?: string, thread?: string) => {
  const context = use(DraftContext);
  if (!context) {
    throw new Error("BoardComposer requires BoardDrafts.");
  }
  const [drafts, setDrafts] = context;
  const key =
    channel === undefined ? "new-task" : JSON.stringify([channel, thread]);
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
