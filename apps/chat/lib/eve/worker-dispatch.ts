import { workerApi } from "./worker-endpoint";
import { z } from "zod";

const openedSession = z.object({
  sessionId: z.string().min(1),
  deliveryId: z.string().min(1).optional(),
});

/** Server-side EVE v1 operations. The injected request supplies origin and identity. */
export const workerDispatch = (
  request: (path: string, init: RequestInit) => Promise<Response>
) => {
  const sessions = `${workerApi}/session`;
  const post = async (path: string, body: object, signal: AbortSignal) =>
    await request(path, { method: "POST", body: JSON.stringify(body), signal });

  const open = async (
    operationId: string,
    signal: AbortSignal,
    message?: unknown
  ) => {
    const response = await post(sessions, { operationId, message }, signal);
    if (!response.ok) {
      return { ok: false as const, status: response.status };
    }
    return { ok: true as const, ...openedSession.parse(await response.json()) };
  };

  return { open };
};
