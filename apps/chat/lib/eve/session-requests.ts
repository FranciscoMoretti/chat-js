import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import { workerApi } from "./worker-endpoint";

export const sessionEndpoint = `${workerApi}/session`;
const streamIndex = /^\d{1,12}$/u;
export const safeStreamQuery = (
  params: ReadonlyNativeSurface<URLSearchParams>
): URLSearchParams | null => {
  const result = new URLSearchParams();
  for (const [key, value] of params) {
    if (result.has(key)) {
      return null;
    }
    if (key === "startIndex") {
      if (!streamIndex.test(value)) {
        return null;
      }
    } else if (!(
      ((key === "includeTailIndex" || key === "streamControlVersion") &&
        value === "1") ||
      (key === "follow" && value === "false")
    )) {
      return null;
    }
    result.set(key, value);
  }
  return result;
};

/** Read a small session command without buffering an unbounded HTTP request. */
export const readSessionBody = async (
  request: ReadonlyNativeSurface<Request>
): Promise<unknown> => {
  const reader = request.clone().body?.getReader();
  if (!reader) {
    return null;
  }
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      // oxlint-disable-next-line eslint/no-await-in-loop -- Read and bound each sequential stream chunk before requesting the next.
      const part = await reader.read();
      if (part.done) {
        break;
      }
      bytes += part.value.byteLength;
      if (bytes > 24_000) {
        void reader.cancel();
        return null;
      }
      text += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
};
