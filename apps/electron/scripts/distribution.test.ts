import { expect, test } from "bun:test";
import { distribution } from "./distribution";

const app = {
  appName: "Board",
  appPrefix: "board",
  appUrl: "https://board.example.com",
};
test("desktop development works without a public web origin", () => {
  const identity = { appName: app.appName, appPrefix: app.appPrefix };
  expect(distribution(identity, {}).appUrl).toBe("http://localhost:3000");
  expect(distribution(identity, { DESKTOP_ORIGIN: app.appUrl })).toEqual(app);
  expect(() =>
    distribution(identity, { DESKTOP_UPDATE_REPOSITORY: "acme/board" })
  ).toThrow("HTTPS");
});
test("an unsigned Board companion uses the selected app identity and never infers an update feed", () => {
  expect(
    distribution(
      {
        appName: "Chat",
        appPrefix: "chat",
        appUrl: "https://chat.example.com",
      },
      {
        DESKTOP_APP_NAME: app.appName,
        DESKTOP_APP_PREFIX: app.appPrefix,
        DESKTOP_ORIGIN: `${app.appUrl}/`,
      }
    )
  ).toEqual(app);
  expect(
    distribution(app, { DESKTOP_UPDATE_REPOSITORY: "acme/board-desktop" })
  ).toMatchObject({ updateRepository: "acme/board-desktop" });
});
test("a display-name change can explicitly retain its previous profile", () => {
  expect(
    distribution(
      {
        appName: "Chat",
        appPrefix: "chatjs",
        appUrl: "https://chat.example.com",
      },
      { DESKTOP_PROFILE_NAME: "ChatJS" }
    )
  ).toEqual({
    appName: "Chat",
    appPrefix: "chatjs",
    appUrl: "https://chat.example.com",
    profileName: "ChatJS",
  });
  expect(() =>
    distribution(app, { DESKTOP_PROFILE_NAME: "../other" })
  ).toThrow();
});
test.each([
  "http://public.example.org",
  "https://a:b@trusted.example.org",
  "https://app.test/path",
  "https://app.test#token",
  "https://app.test?token",
  "file:///tmp/test",
  "data:text/plain,sample",
])("reject unsafe app origin %s", (url) => {
  expect(() => distribution(app, { DESKTOP_ORIGIN: url })).toThrow();
});
test.each(["https", "javascript", "file", "bad/scheme", "--flag", ""])(
  "reject unsafe app scheme %s",
  (scheme) => {
    expect(() => distribution(app, { DESKTOP_APP_PREFIX: scheme })).toThrow();
  }
);
test("reject unsafe updater configuration", () => {
  for (const repository of [
    "https://github.com/owner/repo",
    "../../evil",
    "owner/app?release",
  ]) {
    expect(() =>
      distribution(app, { DESKTOP_UPDATE_REPOSITORY: repository })
    ).toThrow();
  }
  expect(() =>
    distribution(app, {
      DESKTOP_UPDATE_REPOSITORY: "acme/app",
      DESKTOP_ORIGIN: "http://localhost:3000",
    })
  ).toThrow();
});
