import { getAppSession } from "./auth";
import type { ReadonlyNativeSurface } from "./readonly-native-surface";

/** Resolve the registered account for this request. Ownership checks remain with the caller. */
export const getAccountUserId = async (
  headers: ReadonlyNativeSurface<Headers>,
  options?: { readonly fresh?: boolean }
): Promise<string | null> => {
  const session = await getAppSession({
    headers,
    ...(options?.fresh === true && { query: { disableCookieCache: true } }),
  });
  return session?.user.id ?? null;
};
