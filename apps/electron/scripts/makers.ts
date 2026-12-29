import { MakerDMG } from "@electron-forge/maker-dmg";
import { MakerDeb } from "@electron-forge/maker-deb";
import { MakerRpm } from "@electron-forge/maker-rpm";
import { MakerSquirrel } from "@electron-forge/maker-squirrel";
import { MakerZIP } from "@electron-forge/maker-zip";

export const makers = (branding: {
  appName: string;
  appPrefix: string;
  appUrl: string;
}) => {
  const { appName, appPrefix } = branding;
  return [
    new MakerZIP({}, ["darwin"]),
    new MakerDMG(
      {
        name: `${appName}-mac`,
        title: appName,
        icon: "./build/icon.icns",
      },
      ["darwin"]
    ),
    new MakerSquirrel(
      {
        description: `${appName} desktop application`,
        name: appPrefix,
        title: appName,
        setupExe: `${appName}-windows.exe`,
        setupIcon: "./build/icon.ico",
        iconUrl: new URL("/favicon.ico", branding.appUrl).href,
      },
      ["win32"]
    ),
    new MakerDeb(
      {
        options: {
          bin: appPrefix,
          name: appPrefix,
          mimeType: [`x-scheme-handler/${appPrefix}`],
          categories: ["Utility"],
          homepage: branding.appUrl,
          icon: "./build/icon.png",
        },
      },
      ["linux"]
    ),
    new MakerRpm(
      {
        options: {
          bin: appPrefix,
          name: appPrefix,
          mimeType: [`x-scheme-handler/${appPrefix}`],
          homepage: branding.appUrl,
          icon: "./build/icon.png",
          license: "Apache-2.0",
        },
      },
      ["linux"]
    ),
  ];
};
