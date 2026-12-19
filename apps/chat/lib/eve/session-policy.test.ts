import { expect, test, vi } from "vitest";
import { isAccountSession, requireAccountSession } from "./session-identity";

test("session class is pinned to the verified initiator, not current caller attributes", () => {
  const guest = {
    auth: {
      initiator: { authenticator: "chatjs-disposable-guest", attributes: {} },
      current: {
        authenticator: "chatjs-gateway",
        attributes: { chatjsSessionKind: "account" },
      },
    },
  };
  expect(isAccountSession(guest)).toBe(false);
  expect(() => {
    requireAccountSession(guest);
  }).toThrow("account session");
  const account = {
    auth: {
      initiator: {
        authenticator: "chatjs-gateway",
        attributes: { chatjsSessionKind: "guest" },
      },
    },
  };
  expect(isAccountSession(account)).toBe(true);
  expect(() => {
    requireAccountSession(account);
  }).not.toThrow();
});

test("account capabilities reject missing persisted authentication", () => {
  expect(() => {
    requireAccountSession({ auth: { initiator: null } });
  }).toThrow("account session");
});
test.each([
  [{ fast: "local/small" }, "local/small"],
  [{ fast: "local/small", guest: "local/visitor" }, "local/visitor"],
])(
  "guest policy takes the installed gateway's role %j",
  async (roles, expected) => {
    vi.resetModules();
    vi.doMock("@/chatjs/providers/gateway-defaults", () => ({
      gatewayModelDefaults: {
        roles: { balanced: "balanced", smart: "smart", ...roles },
      },
      gatewayCapabilities: { image: false, video: false },
    }));
    try {
      const { GUEST_POLICY } =
        await import("@/chatjs/plugins/guest-chat/guest-policy");
      expect(GUEST_POLICY.modelId).toBe(expected);
    } finally {
      vi.doUnmock("@/chatjs/providers/gateway-defaults");
      vi.resetModules();
    }
  }
);
test("account capabilities reject unknown authenticators", () => {
  expect(() => {
    requireAccountSession({
      auth: { initiator: { authenticator: "uninstalled-profile" } },
    });
  }).toThrow("account session");
});
