import { expect, test, vi } from "vitest";
import { findSessionProfile } from "../../agent/lib/chat/session-profile";

const mocks = vi.hoisted(() => ({
  profiles: new Array<{ authenticator: string; instructions: string }>(),
}));
vi.mock("@/chatjs/generated/installed-session-profiles", () => ({
  installedSessionProfiles: mocks.profiles,
}));

const resolve = async (authenticator: string) =>
  await findSessionProfile({ auth: { initiator: { authenticator } } });

test("only an application initiator can select an installed session policy", async () => {
  const profile = {
    authenticator: "chatjs-example",
    instructions: "restricted",
  };
  mocks.profiles.push(
    profile,
    { ...profile, authenticator: "chatjs-gateway" },
    { ...profile, authenticator: "slack-webhook" }
  );
  try {
    const session = {
      auth: {
        initiator: { authenticator: "chatjs-example" },
        current: { authenticator: "chatjs-gateway" },
      },
    };
    await expect(findSessionProfile(session)).resolves.toBe(profile);
    await expect(
      findSessionProfile({ auth: { initiator: null } })
    ).resolves.toBeNull();
    await expect(resolve("chatjs-gateway")).resolves.toBeNull();
    await expect(resolve("slack-webhook")).resolves.toBeNull();
    await expect(resolve("chatjs-removed")).rejects.toThrow("not installed");
    mocks.profiles.push({ ...profile, instructions: "duplicate" });
    await expect(resolve("chatjs-example")).rejects.toThrow(
      "Multiple session profiles"
    );
  } finally {
    mocks.profiles.length = 0;
  }
});
