import { expect, test } from "bun:test";
import { makers } from "./makers";

test("macOS, Windows and Linux makers use the same Board identity and protocol", async () => {
  const configs = makers({
    appName: "Board",
    appPrefix: "board",
    appUrl: "https://board.example.com",
  });
  await Promise.all(
    configs.map(async (maker) => {
      await maker.prepareConfig(
        maker.platforms.includes("darwin") ? "universal" : "x64"
      );
    })
  );
  const options = (target: string) =>
    configs
      .filter((maker) => maker.platforms.includes(target))
      .map((maker) => maker.config);
  expect(options("darwin")).toEqual([{}, { name: "Board-mac" }]);
  expect(options("win32")).toMatchObject([
    { name: "board", setupExe: "Board-windows.exe" },
  ]);
  const linux = options("linux");
  expect(linux).toHaveLength(2);
  for (const config of linux) {
    expect(config).toMatchObject({
      options: {
        name: "board",
        bin: "board",
        homepage: "https://board.example.com",
        mimeType: ["x-scheme-handler/board"],
      },
    });
  }
});
