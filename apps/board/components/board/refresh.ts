import { startTransition } from "react";

// Batch from the first event of a burst. A sustained stream must neither
// postpone refresh forever nor cancel a slower in-flight request.
export const boardRefresh = (
  signal: AbortSignal,
  refresh: () => Promise<void>
) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = false;
  const schedule = () => {
    if (signal.aborted) {
      return;
    }
    if (timer !== undefined) {
      pending = true;
      return;
    }
    timer = setTimeout(() => {
      pending = false;
      startTransition(async () => {
        try {
          await refresh();
        } finally {
          timer = undefined;
          if (pending) {
            schedule();
          }
        }
      });
    }, 150);
  };
  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(timer);
    },
    { once: true }
  );
  return schedule;
};
