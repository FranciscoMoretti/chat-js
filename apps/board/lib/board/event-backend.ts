import type { Backend } from "@vercel/board";

// Board 0.88 derives wait in seconds from the SSE deadline. A round trip
// through seconds can give AbortSignal.timeout a fractional millisecond on
// local and Postgres. The SDK's original abort signal still caps the wait.
export const withEventDeadline = (backend: Backend): Backend => ({
  ...backend,
  events: async (caller, query, signal) => {
    const { wait } = query;
    return await backend.events(
      caller,
      wait === undefined || Number.isInteger(wait * 1000)
        ? query
        : { ...query, wait: Math.ceil(wait) },
      signal
    );
  },
});
