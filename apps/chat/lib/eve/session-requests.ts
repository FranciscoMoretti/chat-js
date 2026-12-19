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
