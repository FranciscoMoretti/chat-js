interface Store {
  fetch: (request: Request) => Promise<Response>;
  close: () => Promise<void>;
}
interface Entry {
  store: Promise<Store>;
  users: number;
  idle?: ReturnType<typeof setTimeout>;
}

// A tenant can hold a live event stream for minutes. Retire only idle handles,
// and apply backpressure before opening more pools when every handle is busy.
export const storeCache = (
  open: (id: string) => Promise<Store>,
  limit: number
) => {
  const entries = new Map<string, Entry>();
  const dispose = async (id: string, entry: Entry) => {
    entries.delete(id);
    clearTimeout(entry.idle);
    const store = await entry.store;
    await store.close();
  };
  const retire = async (id: string, entry: Entry) => {
    try {
      await dispose(id, entry);
    } catch (error) {
      console.error("Board storage close failed", error);
    }
  };
  const acquire = (id: string) => {
    const existing = entries.get(id);
    if (existing) {
      clearTimeout(existing.idle);
      existing.users += 1;
      return existing;
    }
    const oldest =
      entries.size >= limit
        ? [...entries].find(([, item]) => !item.users)
        : undefined;
    if (entries.size >= limit && !oldest) {
      return null;
    }
    const store = async () => {
      if (oldest) {
        await dispose(...oldest);
      }
      return await open(id);
    };
    const entry: Entry = { users: 1, store: store() };
    entries.set(id, entry);
    return entry;
  };
  return async (
    id: string,
    request: Request,
    revalidate?: () => Promise<Response | null>
  ) => {
    const entry = acquire(id);
    if (!entry) {
      return new Response(null, {
        status: 503,
        headers: { "retry-after": "5" },
      });
    }
    const release = () => {
      entry.users -= 1;
      if (entry.users || entries.get(id) !== entry) {
        return;
      }
      entries.delete(id);
      entries.set(id, entry);
      entry.idle = setTimeout(() => {
        if (!entry.users && entries.get(id) === entry) {
          void retire(id, entry);
        }
      }, 60_000);
      entry.idle.unref();
    };
    let streaming = false;
    try {
      const service = await entry.store.catch((error: unknown) => {
        if (entries.get(id) === entry) {
          entries.delete(id);
        }
        throw error;
      });
      const denied = await revalidate?.();
      if (denied) {
        return denied;
      }
      const response = await service.fetch(request);
      // The SDK has already materialized ordinary JSON responses. Streams
      // keep a lease until completion, disconnect, or downstream cancellation.
      if (
        response.body &&
        (response.headers
          .get("content-type")
          ?.startsWith("text/event-stream") === true ||
          new URL(request.url).pathname.includes("/attachments/"))
      ) {
        const pipe = new TransformStream<Uint8Array, Uint8Array>();
        void response.body
          .pipeTo(pipe.writable, { signal: request.signal })
          .catch(() => {
            /* propagated to the response reader */
          })
          .finally(release);
        streaming = true;
        return new Response(pipe.readable, response);
      }
      return response;
    } finally {
      if (!streaming) {
        release();
      }
    }
  };
};
