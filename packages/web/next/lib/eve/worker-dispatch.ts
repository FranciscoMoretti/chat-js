import { setTimeout as delay } from "node:timers/promises";
import { workerApi } from "./worker-endpoint";
import { z } from "zod";

const openedSession = z.object({
  sessionId: z.string().min(1),
  deliveryId: z.string().min(1).optional(),
});

const acceptedDelivery = z.object({ deliveryId: z.string().min(1) });

const sessionError = z.object({ code: z.string().optional() });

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

  /** Open the active session and deliver a keyed input. Retry only explicit lifecycle responses. */
  const deliver = async (
    operationId: string,
    input: Readonly<{
      message: string;
      idempotencyKey: string;
      clientContext: object;
    }>,
    signal: AbortSignal,
    readyDelays: readonly number[]
  ) => {
    const openSession = async () => {
      const response = await open(operationId, signal);
      if (!response.ok) {
        throw new Error(`EVE session open failed (HTTP ${response.status}).`);
      }
      return response.sessionId;
    };
    const send = async (sessionId: string) => {
      const response = await post(
        `${sessions}/${encodeURIComponent(sessionId)}`,
        input,
        signal
      );
      if (response.ok) {
        return {
          ok: true as const,
          sessionId,
          code: undefined,
          ...acceptedDelivery.parse(await response.json()),
        };
      }
      const problem = sessionError.safeParse(
        await response.json().catch(() => null)
      );
      return {
        ok: false as const,
        status: response.status,
        code: problem.data?.code,
      };
    };
    let sessionId = await openSession();
    let result = await send(sessionId);
    if (result.code === "session_not_active") {
      sessionId = await openSession();
      result = await send(sessionId);
    }
    for (const milliseconds of readyDelays) {
      if (result.code !== "session_not_ready") {
        break;
      }
      // oxlint-disable-next-line eslint/no-await-in-loop -- EVE must first report a session that is still starting.
      await delay(milliseconds, undefined, { signal });
      // oxlint-disable-next-line eslint/no-await-in-loop -- Each EVE response determines whether retrying the same keyed input is safe.
      result = await send(sessionId);
    }
    if (!result.ok) {
      throw new Error(
        `EVE delivery failed (HTTP ${result.status}${result.code === undefined ? "" : `, ${result.code}`}).`
      );
    }
    return { sessionId: result.sessionId, deliveryId: result.deliveryId };
  };
  return { open, deliver };
};
