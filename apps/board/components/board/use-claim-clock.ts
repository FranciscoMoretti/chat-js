"use client";

import type { MessageView } from "@vercel/board";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";

// Board can let a claim expire without a feed event. Wake only at the next
// expiry, then recheck filtered task pages for newly available work.
export const useClaimClock = (messages: MessageView[], preview: boolean) => {
  const cache = useQueryClient();
  const [now, setNow] = useState(() => (preview ? 0 : Date.now()));
  let next = Infinity;
  for (const { task } of messages) {
    if (task?.state === "claimed" && task.claim) {
      const until = Date.parse(task.claim.until);
      if (until > now) {
        next = Math.min(next, until);
      }
    }
  }
  useEffect(() => {
    if (!Number.isFinite(next) || preview) {
      return () => {
        /* No live claims. */
      };
    }
    const timer = setTimeout(
      () => {
        setNow(Date.now());
        void cache.invalidateQueries({ queryKey: ["board", "tasks"] });
      },
      Math.max(0, next - Date.now()) + 1
    );
    return () => {
      clearTimeout(timer);
    };
  }, [cache, next, preview]);
  return now;
};
