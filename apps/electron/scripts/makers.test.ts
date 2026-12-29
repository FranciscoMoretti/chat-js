import { expect, test } from "bun:test";
import { makers } from "./makers";

test.each([
  { appName: "Chat", appPrefix: "chatjs" },
  { appName: "Board", appPrefix: "board" },
])(
  "$appName installers use the product name, icon and stable protocol",
  async ({ appName, appPrefix }) => {
    const appUrl = `https://${appPrefix}.example.com`;
    const configs = makers({ appName, appPrefix, appUrl });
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
    expect(options("darwin")).toEqual([
      {},
      { name: `${appName}-mac`, title: appName, icon: "./build/icon.icns" },
    ]);
    expect(options("win32")).toMatchObject([
      {
        name: appPrefix,
        title: appName,
        setupExe: `${appName}-windows.exe`,
        setupIcon: "./build/icon.ico",
        iconUrl: `${appUrl}/favicon.ico`,
      },
    ]);
    const linux = options("linux");
    expect(linux).toHaveLength(2);
    for (const config of linux) {
      expect(config).toMatchObject({
        options: {
          name: appPrefix,
          bin: appPrefix,
          homepage: appUrl,
          icon: "./build/icon.png",
          mimeType: [`x-scheme-handler/${appPrefix}`],
        },
      });
    }
  }
);
