import type { AuthenticationIntegration } from "@/chatjs/core/authentication/contracts";
import {
  ELECTRON_AUTH_CLIENT_ID,
  ELECTRON_AUTH_COOKIE_PREFIX,
} from "@/chatjs/shared/chat/electron-protocol";
import { ELECTRON_APP_SCHEME } from "../electron-auth";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";
import { electron } from "@better-auth/electron";

const plugin = electron({
  clientID: ELECTRON_AUTH_CLIENT_ID,
  cookiePrefix: ELECTRON_AUTH_COOKIE_PREFIX,
});

// Electron sends Origin directly. Accept only the exact synthetic origin,
// even when Better Auth would also trust other paths under the same scheme.
const electronAuthPlugin = {
  ...plugin,

  // oxlint-disable-next-line eslint/require-await -- Better Auth requires its request guard to return a promise.
  async onRequest(
    request: ReadonlyNativeSurface<Request>
  ): Promise<{ response: Response } | undefined> {
    const origin = request.headers.get("origin");
    const electronOrigin = request.headers.get("electron-origin");
    const expectedOrigin = `${ELECTRON_APP_SCHEME}:/`;
    if (
      (electronOrigin !== null && electronOrigin !== expectedOrigin) ||
      ((origin ?? "").startsWith(`${ELECTRON_APP_SCHEME}:`) &&
        origin !== expectedOrigin)
    ) {
      return {
        response: new Response("Invalid Electron origin", { status: 403 }),
      };
    }
    return undefined;
  },
};

const desktopAuth = {
  plugins: [electronAuthPlugin],
  trustedOrigins: [`${ELECTRON_APP_SCHEME}:/`],
  isAuthRoute: (url) =>
    url.pathname === "/device-login" ||
    ((url.pathname === "/login" || url.pathname === "/register") &&
      url.searchParams.get("client_id") === ELECTRON_AUTH_CLIENT_ID),
} satisfies AuthenticationIntegration;
export { electronAuthPlugin };

export default desktopAuth;
