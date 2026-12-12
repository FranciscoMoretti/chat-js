import { installationSelectionSchema } from "../../../packages/registry/installation";
import {
  readInstallationInput,
  encodeAppPreset,
} from "../../../packages/registry/app-preset";
import { commandAppPreset, attachPreviewFile } from "./create-fixtures.mts";
/* eslint-disable no-await-in-loop -- Each native picker interaction must settle before the next. */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { expect } from "playwright/test";
import { iconLibraries } from "shadcn/icons";
import { verifyPreviewRecovery } from "./create-recovery";
import { checkCreateHistory } from "./create-history.mjs";
import { checkCreateThemeExport } from "./create-theme-export";
import {
  decodePreset,
  encodePreset,
  PRESET_STYLES,
  PRESET_ICON_LIBRARIES,
} from "shadcn/preset";

const output = fileURLToPath(
  new URL("../uiverify-screenshots/", import.meta.url)
);
await mkdir(output, { recursive: true });
const origin =
  process.env.CREATE_BASE_URL ??
  `http://localhost:${process.env.PORT ?? "3172"}`;
const browser = await chromium.launch();
const errors: string[] = [];
try {
  const page = await browser.newPage({
    storageState: process.env.CREATE_STORAGE_STATE,
    viewport: { width: 1440, height: 1000 },
    reducedMotion: "reduce",
    colorScheme: "light",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  page.setDefaultTimeout(15_000);
  page.on("pageerror", (error) => {
    errors.push(error.message);
  });
  await page.goto(`${origin}/create`, {
    waitUntil: "domcontentloaded",
  });
  const frame = page.frameLocator("iframe");
  const openAppearance = async () => {
    await expect(
      page.getByRole("button", { name: "Get Code", exact: true }).first()
    ).toBeEnabled();
    const tab = page.getByRole("tab", { name: "Appearance", exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
  };
  const code = async () => {
    await openAppearance();
    const text = await page
      .getByRole("button", { name: /^--preset /u })
      .textContent();
    return (text ?? "").replace("--preset ", "").trim();
  };
  const waitForPreset = async (expectedCode?: string) => {
    await openAppearance();
    let lastState = "";
    // Poll a fresh, atomic DOM snapshot: nuqs commits URL state asynchronously.
    // Capturing a host code once can wait forever for a superseded transition.
    try {
      await expect
        .poll(
          async () => {
            const state = await page.evaluate(() => {
              const title =
                document
                  .querySelector('button[title^="--preset "]')
                  ?.getAttribute("title") ?? "";
              return {
                host: title.replace("--preset ", ""),
                url: new URLSearchParams(location.search).get("preset") ?? "b0",
                preview: document
                  .querySelector("iframe")
                  ?.contentDocument?.querySelector<HTMLElement>(
                    '[data-testid="chat-preview"]'
                  )?.dataset.preset,
              };
            });
            lastState = JSON.stringify({
              ...state,
              hostDecoded: decodePreset(state.host),
              previewDecoded:
                state.preview !== undefined && state.preview.length > 0
                  ? decodePreset(state.preview)
                  : null,
            });
            if (
              !state.host ||
              state.host !== state.url ||
              (expectedCode !== undefined && state.host !== expectedCode)
            ) {
              return false;
            }
            const preset = decodePreset(state.host);
            if (!preset) {
              return false;
            }
            // Native provider fixes these radii only inside the preview.
            if (preset.style === "lyra" || preset.style === "sera") {
              preset.radius = "none";
            } else if (preset.style === "rhea" && preset.radius === "large") {
              preset.radius = "default";
            }
            return state.preview === encodePreset(preset);
          },
          {
            timeout: 60_000,
            message:
              "Committed native host and canonical preview presets settle",
          }
        )
        .toBe(true);
    } catch (error) {
      throw new Error(
        `Preset synchronization failed at ${page.url()}: ${lastState}`,
        {
          cause: error,
        }
      );
    }
    await frame.locator("body").evaluate(async () => {
      await document.fonts.ready;
      const style = document.createElement("style");
      style.textContent = "nextjs-portal { display: none !important; }";
      document.head.append(style);
    });
  };
  const pick = async (label: string, value: string) => {
    console.log(`Checking ${label}: ${value}`);
    await page
      .getByRole("button", { name: new RegExp(`^${label} `, "u") })
      .click();
    const choice = page.getByRole("menuitemradio", {
      name: value,
      exact: true,
    });
    await choice.click();
    await expect(choice).toHaveAttribute("aria-checked", "true");
    await choice.press("Escape");
    await choice.waitFor({ state: "hidden" });
    await waitForPreset();
  };
  const capture = async (name: string) => {
    await page.screenshot({
      path: `${output}${name}.png`,
      animations: "disabled",
      style: "nextjs-portal { visibility: hidden !important; }",
    });
  };
  await waitForPreset();
  const home = page.getByRole("link", { name: "ChatJS home" });
  await expect(home).toHaveAttribute("href", "/");
  await expect(home).toHaveText("");
  await expect(home.locator("svg")).toHaveCSS("width", "24px");
  await expect(
    frame
      .getByTestId("chat-preview")
      .getByText("ChatJS", { exact: true })
      .first()
  ).toBeVisible();
  await capture("create-default");
  assert.notEqual(
    await frame
      .locator(
        '[data-slot="message"][data-align="end"] [data-slot="bubble-content"]'
      )
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgba(0, 0, 0, 0)"
  );

  const shapes = new Set<string>();
  for (const style of PRESET_STYLES) {
    await pick("Style", style[0].toUpperCase() + style.slice(1));
    shapes.add(
      await frame.locator('[data-slot="input-group"]').evaluate((el) => {
        const css = getComputedStyle(el);
        return JSON.stringify([
          css.borderRadius,
          css.backgroundColor,
          css.borderWidth,
        ]);
      })
    );
  }
  assert.ok(
    shapes.size > 1,
    "Native styles change the rendered CSS appearance"
  );
  const nativeGlyphs = new Set<string>();
  const appGlyphs = new Set<string>();
  for (const library of PRESET_ICON_LIBRARIES) {
    await pick("Icon Library", iconLibraries[library].title);
    appGlyphs.add(
      await frame
        .getByRole("button", { name: "Send" })
        .locator("svg")
        .innerHTML()
    );
    await page
      .getByRole("button", { name: "Theme Neutral", exact: true })
      .click();
    const checked = page.getByRole("menuitemradio", {
      name: "Neutral",
      exact: true,
    });
    nativeGlyphs.add(await checked.locator("svg").innerHTML());
    await checked.press("Escape");
    await expect(checked).toBeHidden();
  }
  assert.equal(nativeGlyphs.size, PRESET_ICON_LIBRARIES.length);
  assert.equal(
    appGlyphs.size,
    PRESET_ICON_LIBRARIES.length,
    "The preview send button follows each selected icon library"
  );
  await pick("Style", "Nova");
  await pick("Theme", "Rose");
  await pick("Font", "Inter");
  await pick("Heading", "Lora");
  await pick("Chart Color", "Blue");
  assert.equal(
    await frame
      .locator('[data-slot="input-group"]')
      .evaluate((el) => getComputedStyle(el).opacity),
    "1"
  );
  assert.match(
    await frame
      .locator("body")
      .evaluate((el) =>
        getComputedStyle(el).getPropertyValue("--font-heading")
      ),
    /lora/iu
  );

  const beforeShuffle = await code();
  const styleGroup = page
    .locator('[class*="group/picker"]')
    .filter({ has: page.getByRole("button", { name: /^Style /u }) });
  await styleGroup.getByRole("button", { name: "Lock", exact: true }).click();
  await page.getByRole("button", { name: "Shuffle", exact: true }).click();
  await page.waitForFunction(
    (previous) =>
      new URLSearchParams(location.search).get("preset") !== previous,
    beforeShuffle
  );
  await waitForPreset();
  assert.equal(
    decodePreset(await code())?.style,
    "nova",
    "Shuffle honors upstream locks"
  );
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await waitForPreset(beforeShuffle);
  assert.equal(await code(), beforeShuffle, "Undo restores the native preset");
  await styleGroup.getByRole("button", { name: "Unlock", exact: true }).click();

  await page.getByRole("button", { name: "Open Preset", exact: true }).click();
  const presetDialog = page.getByRole("dialog", { name: "Open Preset" });
  await presetDialog.getByLabel("Preset code").fill("invalid");
  assert.equal(
    await presetDialog
      .getByRole("button", { name: "Open", exact: true })
      .isEnabled(),
    false
  );
  await presetDialog
    .getByLabel("Preset code")
    .fill(`--preset ${beforeShuffle}`);
  await presetDialog.getByRole("button", { name: "Open", exact: true }).click();
  await waitForPreset(beforeShuffle);

  await page.getByRole("tab", { name: "Plugins", exact: true }).click();
  const panel = page.getByRole("region", { name: "Configure your app" });
  await panel
    .getByRole("checkbox", { name: "Attachment Uploads", exact: true })
    .check();
  await page.getByRole("tab", { name: "Agent", exact: true }).click();
  await page
    .getByRole("checkbox", { name: "Deep Research", exact: true })
    .check();
  const choose = async (label: string, value: string) => {
    await page
      .getByRole("radiogroup", { name: label, exact: true })
      .getByRole("radio", { name: value, exact: true })
      .check();
  };
  await choose("Sandbox", "Vercel Sandbox");
  await page.getByRole("tab", { name: "Setup", exact: true }).click();
  await choose("Model gateway", "OpenRouter");
  await choose("File storage", "S3");
  await page
    .getByLabel("Storage bucket", { exact: true })
    .fill("my-chat-uploads");
  await page.getByRole("tab", { name: "App", exact: true }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await page
    .getByRole("button", { name: "Get Code", exact: true })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Create your ChatJS app" });
  await dialog.getByRole("switch", { name: "Use pointer on buttons" }).check();
  await expect(dialog.getByRole("switch")).toHaveCount(1);
  await dialog
    .getByRole("button", { name: "Copy Command", exact: true })
    .click();
  const command = await page.evaluate(
    async () => await navigator.clipboard.readText()
  );
  assert.equal(commandAppPreset(command).gateway, "openrouter");
  assert.equal(commandAppPreset(command).sandbox, "vercel");
  assert.equal(
    commandAppPreset(command).storage?.options.bucket,
    "my-chat-uploads"
  );
  assert.match(command, /--no-rtl --pointer$/u);
  await capture("create-installation");
  await page.keyboard.press("Escape");
  await waitForPreset();
  await attachPreviewFile(frame);
  await frame.getByRole("button", { name: "Remove attachment" }).waitFor();
  assert.equal(await frame.locator("html").getAttribute("dir"), "ltr");

  await page
    .getByRole("button", { name: "Menu Default / Solid", exact: true })
    .click();
  await page
    .getByRole("menuitemradio", { name: "Inverted", exact: true })
    .click();
  await page
    .getByRole("menuitemradio", { name: "Translucent", exact: true })
    .click();
  await page.keyboard.press("Escape");
  await waitForPreset();
  await frame.getByRole("button", { name: /^Chat menu:/u }).click();
  await capture("create-custom-light-menu");
  await frame
    .getByRole("menuitem", { name: "Rename", exact: true })
    .press("Escape");
  await page.getByRole("button", { name: "Toggle theme", exact: true }).click();
  await frame.locator('[data-mode="dark"]').waitFor();
  await capture("create-custom-dark");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const share = await page.evaluate(
    async () => await navigator.clipboard.readText()
  );
  const sharedPreset = await code();
  await page
    .getByRole("button", { name: "Tool examples", exact: true })
    .click();
  await frame.getByRole("button", { name: /^Worked\b/u }).click();
  await frame.getByText("Launch research", { exact: true }).waitFor();
  await frame.locator('input[type="file"]').waitFor({ state: "attached" });
  await capture("create-tool-states");
  await page.getByRole("button", { name: "New chat", exact: true }).click();
  await frame
    .getByRole("heading", { name: "How can I help you today?" })
    .waitFor();
  await frame.locator('input[type="file"]').waitFor({ state: "attached" });
  await page
    .getByRole("button", { name: "Mobile preview", exact: true })
    .click();
  await capture("create-empty-mobile");
  await frame.getByLabel("Message", { exact: true }).fill("Hello from my app");
  await frame.getByRole("button", { name: "Send" }).click();
  await frame.getByText("Hello from my app", { exact: true }).waitFor();
  await frame.getByText(/This is a local preview/u).waitFor();

  await page.goto(share, { waitUntil: "domcontentloaded" });
  await waitForPreset(sharedPreset);
  assert.equal(await code(), sharedPreset);
  await page
    .getByRole("button", { name: "Get Code", exact: true })
    .first()
    .click();
  const restored = commandAppPreset(
    await dialog.getByTestId("create-command").textContent()
  );
  expect(restored.storage?.options.bucket).toBe("my-chat-uploads");
  expect(restored.sandbox).toBe("vercel");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(
    page.getByRole("tab", { name: "Appearance", exact: true })
  ).toBeVisible();
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    ),
    true,
    "No mobile horizontal overflow"
  );
  await capture("create-mobile");
  await page
    .getByRole("button", { name: "Get Code", exact: true })
    .first()
    .click();
  await dialog
    .getByRole("button", { name: "Copy Command", exact: true })
    .waitFor();
  await capture("create-mobile-installation");
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 320, height: 780 });
  await page.addStyleTag({
    content: "html { font-size: 200%; }",
  });
  const mobileGetCode = page
    .getByRole("button", { name: "Get Code", exact: true })
    .first();
  const brandBounds = await page
    .getByRole("link", { name: "ChatJS home" })
    .boundingBox();
  assert.ok(brandBounds && brandBounds.width >= 16);
  const getCodeBounds = await mobileGetCode.boundingBox();
  assert.ok(getCodeBounds && getCodeBounds.x + getCodeBounds.width <= 320);
  await capture("create-mobile-large-text");
  await mobileGetCode.click();
  await dialog
    .getByRole("button", { name: "Copy Command", exact: true })
    .waitFor();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/create?base=aria`);
  await page
    .getByRole("heading", { name: "This setup is not available yet." })
    .waitFor();
  await page.getByRole("button", { name: "Use Base UI and Next.js" }).click();
  await waitForPreset();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${origin}/create`);
  await waitForPreset("b0");
  const beforeHover = page.url();
  await page.getByRole("button", { name: /^Style /u }).click();
  await page.getByRole("menuitemradio", { name: "Mira", exact: true }).hover();
  await expect(frame.getByTestId("chat-preview")).toHaveAttribute(
    "data-style",
    "mira"
  );
  assert.equal(
    page.url(),
    beforeHover,
    "Hover doesn't commit preset or history"
  );
  await page
    .getByRole("menuitemradio", { name: "Mira", exact: true })
    .press("Escape");
  await waitForPreset("b0");
  assert.equal(page.url(), beforeHover, "Escape restores the committed preset");

  const publicQuery = new URLSearchParams({
    token: "private",
    app: encodeAppPreset(
      installationSelectionSchema.parse({
        storage: { source: "s3", options: { bucket: "public-bucket" } },
      })
    ),
  });
  await page.goto(`${origin}/create?${publicQuery}`);
  await waitForPreset("b0");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const publicLink = new URL(
    await page.evaluate(async () => await navigator.clipboard.readText())
  );
  assert.equal(publicLink.searchParams.has("token"), false);
  assert.equal(
    readInstallationInput(publicLink.searchParams.get("app") ?? "").storage
      ?.options?.bucket,
    "public-bucket"
  );
  publicQuery.set(
    "app",
    encodeAppPreset(
      installationSelectionSchema.parse({
        storage: {
          source: "s3",
          options: { bucket: "public-bucket", secret: "private" },
        },
      })
    )
  );
  await page.goto(`${origin}/create?${publicQuery}`);
  await expect(
    page.getByRole("button", { name: "Share", exact: true })
  ).toBeDisabled();

  await page.goto(`${origin}/create?preset=invalid`);
  await expect(frame.getByTestId("chat-preview")).toHaveAttribute(
    "data-style",
    "nova"
  );
  assert.equal(
    await code(),
    "b0",
    "Invalid preset uses the upstream safe default"
  );
  await page.goto(`${origin}/create?template=vite`);
  await page
    .getByRole("heading", { name: "This setup is not available yet." })
    .waitFor();
  assert.equal(await page.locator("iframe").count(), 0);
  await page.getByRole("button", { name: "Use Base UI and Next.js" }).click();
  await waitForPreset();
  await page.evaluate(() =>
    Object.defineProperty(navigator.clipboard, "writeText", {
      configurable: true,
      value: async () => {
        await Promise.resolve();
        throw new DOMException("denied", "NotAllowedError");
      },
    })
  );
  await page.getByRole("button", { name: /^--preset /u }).click();
  await page
    .getByText("Could not copy. Select the text and copy it manually.", {
      exact: true,
    })
    .waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Copied", exact: true }).count(),
    0
  );
  await page.setViewportSize({ width: 1440, height: 1000 });
  await checkCreateHistory(page, origin);
  await checkCreateThemeExport(page, origin);
  await capture("create-theme-radius");
  await page.keyboard.press("Escape");
  await verifyPreviewRecovery(page, origin);
  assert.deepEqual(errors, [], "No browser runtime errors");
  console.log(
    `Upstream Create behavior, generated command and captures passed: ${output}`
  );
} finally {
  await browser.close();
}
