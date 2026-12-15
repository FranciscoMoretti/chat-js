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
    } else if (
      !(
        ((key === "includeTailIndex" || key === "streamControlVersion") &&
          value === "1") ||
        (key === "follow" && value === "false")
      )
    ) {
      return null;
    }
    result.set(key, value);
  }
  return result;
};

export const endSessionOnUnload = async (binding: {
  readonly sessionId: string;
  readonly credential: string;
}): Promise<void> => {
  try {
    await fetch(
      `${sessionEndpoint}/${encodeURIComponent(binding.sessionId)}/end`,
      {
        body: "{}",
        headers: {
          authorization: `Bearer ${binding.credential}`,
          "content-type": "application/json",
        },
        keepalive: true,
        method: "POST",
      }
    );
  } catch {
    // Unload delivery is best effort. The server handles abandoned sessions.
  }
};
