import { installationSelectionSchema } from "../../../packages/registry/installation";
import {
  decodeAppPreset,
  encodeAppPreset,
} from "../../../packages/registry/app-preset";
import { expect } from "@uiverify/playwright";
import type { Page, FrameLocator } from "playwright/test";

export const uploadsPreset = encodeAppPreset(
  installationSelectionSchema.parse({
    gateway: "vercel",
    storage: { source: "vercel-blob" },
    plugins: ["attachment-uploads"],
  })
);

/** Exercise the production file-input path with a local, disposable fixture. */
export const attachPreviewFile = async (scope: Page | FrameLocator) => {
  await scope.locator('input[type="file"]').setInputFiles({
    name: "project-notes.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==",
      "base64"
    ),
  });
};

export const selectPreviewTools = async (page: Page) => {
  const mode = await page.getByTestId("chat-preview").getAttribute("data-mode");
  await page.evaluate((theme) => {
    window.postMessage(
      {
        type: "chatjs:create-installation",
        installation: {
          gateway: "vercel",
          plugins: ["research-reports"],
          tools: ["deep-research"],
        },
        mode: theme,
      },
      window.location.origin
    );
  }, mode);
  await expect(
    page.getByText("Launch research", { exact: true })
  ).toBeVisible();
  await expect(
    page.getByText("Research complete. Report saved in the agent workspace.", {
      exact: true,
    })
  ).toBeVisible();
};

/** Decode built-in choices from the CLI output; public config stays explicit. */
export const commandAppPreset = (command: string | null) => {
  const code = /--app-preset (?<code>agent1_[A-Za-z0-9_-]+)/u.exec(
    command ?? ""
  )?.groups?.code;
  if (code === undefined) {
    throw new Error("Missing App preset in command");
  }
  return decodeAppPreset(code);
};
