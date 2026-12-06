import type { UiBase } from "../../registry/ui-bases";
import assert from "node:assert/strict";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import type { Request } from "playwright";
import { expect as baseExpect } from "playwright/test";
import { decodeAppPreset, encodeAppPreset } from "../../registry/app-preset";
import { storageDefinitionSchema } from "../../registry/metadata";
import { parseAgentRecipe, recipePath } from "../src/helpers/agent-recipe";

const expect = baseExpect.configure({ timeout: 60_000 });

interface RuntimeOptions {
  readonly app: string;
  readonly baseUrl: string;
  readonly output: string;
  readonly preset: string;
  readonly uiBase: UiBase;
  readonly createUrl?: string;
  readonly live: boolean;
  readonly uploads: boolean;
}

// Tailwind serializes equivalent colors differently in a generated build and
// the live preview. Compare rendered sRGB channels rather than CSS source text.
const readTheme = (element: Element) => {
  const styles = getComputedStyle(element);
  const context = document.createElement("canvas").getContext("2d");
  if (context === null) {
    throw new Error("Canvas color normalization unavailable");
  }
  const colors = Object.fromEntries(
    ["--background", "--foreground", "--primary"].map((name) => {
      context.fillStyle = styles.getPropertyValue(name).trim();
      context.fillRect(0, 0, 1, 1);
      return [name, [...context.getImageData(0, 0, 1, 1).data]];
    })
  );
  return {
    colors,
    radius: Number(styles.getPropertyValue("--radius").replace("rem", "")),
  };
};

const readNativeRtl = async (app: string): Promise<boolean> => {
  const nativeConfig: unknown = JSON.parse(
    await readFile(path.join(app, "components.json"), "utf-8")
  );
  return (
    typeof nativeConfig === "object" &&
    nativeConfig !== null &&
    "rtl" in nativeConfig &&
    nativeConfig.rtl === true
  );
};

export const checkNativeRuntime = async (options: RuntimeOptions) => {
  const rtl = await readNativeRtl(options.app);
  const browser = await chromium.launch();
  const errors: string[] = [];
  const screenshots: string[] = [];
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
      colorScheme: "light",
      reducedMotion: "reduce",
      permissions: ["clipboard-read", "clipboard-write"],
    });
    // Pin the avatar so network timing cannot change cross-base captures.
    await context.route("https://avatar.vercel.sh/**", async (route) => {
      await route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="#8b8ca1"/></svg>',
      });
    });
    const page = await context.newPage();
    const pendingQueries = new Set<Request>();
    let lastQueryActivity = Date.now();
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/trpc/")) {
        pendingQueries.add(request);
        lastQueryActivity = Date.now();
      }
    });
    const finishQuery = (request: Request) => {
      if (pendingQueries.delete(request)) {
        lastQueryActivity = Date.now();
      }
    };
    page.on("requestfinished", finishQuery);
    page.on("requestfailed", finishQuery);
    // Reload tests persistence after the completed turn has settled. Aborting
    // its final background query would produce a navigation fetch error.
    const settleQueries = async () => {
      await expect
        .poll(
          () =>
            pendingQueries.size === 0 && Date.now() - lastQueryActivity >= 250
        )
        .toBe(true);
    };
    page.setDefaultTimeout(60_000);
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") {
        errors.push(message.text());
      }
    });
    await page.goto(`${options.baseUrl}/api/dev-login`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.locator("html")).toHaveAttribute(
      "dir",
      rtl ? "rtl" : "ltr"
    );
    await expect(
      page.locator('[data-slot="sidebar-container"]')
    ).toHaveAttribute("data-side", rtl ? "right" : "left");
    const composer = page.getByRole("main").getByTestId("multimodal-input");
    await expect(composer).toBeVisible();
    await expect(composer).toBeEditable();
    await expect(
      page.locator('input[type="file"][aria-label="Attach files"]')
    ).toHaveCount(options.uploads ? 1 : 0);
    if (options.uploads) {
      await page
        .getByRole("button", { name: "Composer options", exact: true })
        .click();
      await expect(
        page.getByRole("menuitem", { name: "Attach files", exact: true })
      ).toBeVisible();
      await page.keyboard.press("Escape");
    }
    await composer.fill("Generated composer accepts input");
    await expect(composer).toHaveValue("Generated composer accepts input");
    await composer.fill("");
    await expect(page.getByRole("img", { name: "Dev User" })).toBeVisible();
    await page.screenshot({
      path: path.join(options.output, "generated-desktop-light.png"),
      fullPage: true,
      animations: "disabled",
      style: "nextjs-portal { display: none !important; }",
    });
    screenshots.push("generated-desktop-light.png");
    if (
      await Bun.file(
        path.join(options.app, "chatjs/plugins/search/plugin.json")
      ).exists()
    ) {
      await page.keyboard.press("Control+k");
      const search = page.getByRole("dialog", { name: "Search chats" });
      const input = search.getByRole("combobox", {
        name: "Search conversations",
      });
      await expect(input).toBeEditable();
      await input.fill("Sample query");
      await expect(
        search.getByText("No chats found. Try different words.")
      ).toBeVisible();
      await page.screenshot({
        path: path.join(options.output, "generated-search-light.png"),
        animations: "disabled",
        style: "nextjs-portal { display: none !important; }",
      });
      screenshots.push("generated-search-light.png");
      await search.getByRole("button", { name: "Clear", exact: true }).click();
      await expect(input).toBeFocused();
      await expect(input).toHaveValue("");
      await search.getByRole("button", { name: "Close search" }).click();
      await expect(search).toBeHidden();
    }
    if (options.live) {
      await composer.fill(
        "Reply with exactly: Generated ChatJS verification passed."
      );
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await expect(page).toHaveURL(/\/chat\//u);
      await expect(
        page.getByText("Generated ChatJS verification passed.", { exact: true })
      ).toBeVisible({ timeout: 180_000 });
      await expect(
        page.getByRole("button", { name: "Stop", exact: true })
      ).toHaveCount(0);
      await composer.fill("Conversation draft survives a reload");
      await settleQueries();
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(composer).toHaveValue(
        "Conversation draft survives a reload"
      );
      await composer.fill("");
      await expect(
        page.getByText("Generated ChatJS verification passed.", { exact: true })
      ).toBeVisible();
      await page.screenshot({
        path: path.join(options.output, "generated-live-chat.png"),
        fullPage: true,
        animations: "disabled",
        style: "nextjs-portal { display: none !important; }",
      });
      screenshots.push("generated-live-chat.png");
    }
    // Prove installed W5 code works under the selected native preset.
    const activity = await page.context().newPage();
    activity.on("pageerror", (error) => errors.push(error.message));
    await activity.goto(`${options.baseUrl}/native-ui-check`);
    await expect(
      activity.getByRole("heading", { name: "Generated activity verification" })
    ).toBeVisible();
    await expect(
      activity.getByRole("button", {
        name: "approval-requested Awaiting approval",
      })
    ).toBeVisible();
    const completed = activity.getByRole("button", {
      name: "output-available Completed",
    });
    await completed.press("Enter");
    await expect(completed).toHaveAttribute("aria-expanded", "false");
    await completed.press("Enter");
    await expect(completed).toHaveAttribute("aria-expanded", "true");
    await expect(
      activity.locator('[data-slot="code-block"][role="alert"]')
    ).toHaveText("ErrorSample tool failure");
    const token = activity.locator('[style*="--shiki-light"]').first();
    await expect(token).toBeVisible();
    assert.ok(
      await token.evaluate(
        (el) =>
          getComputedStyle(el).color !==
          getComputedStyle(el.closest("pre") ?? el).color
      ),
      "Generated highlighter token CSS must load"
    );
    await activity.getByRole("button", { name: "Copy", exact: true }).focus();
    await activity
      .getByRole("button", { name: "Copy", exact: true })
      .press("Enter");
    assert.equal(
      await activity.evaluate(async () => await navigator.clipboard.readText()),
      "const result = 42;\n"
    );
    await expect(
      activity.getByRole("button", { name: "Copied", exact: true })
    ).toBeVisible();
    await activity.screenshot({
      path: path.join(options.output, "generated-activity-light.png"),
      fullPage: true,
      animations: "disabled",
      style: "nextjs-portal { display: none !important; }",
    });
    screenshots.push("generated-activity-light.png");
    await activity.setViewportSize({ width: 390, height: 844 });
    await activity.emulateMedia({ colorScheme: "dark" });
    await expect(activity.locator("html")).toHaveClass(/dark/u);
    assert.ok(
      await activity.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await activity.screenshot({
      path: path.join(options.output, "generated-activity-mobile-dark.png"),
      fullPage: true,
      animations: "disabled",
      style: "nextjs-portal { display: none !important; }",
    });
    screenshots.push("generated-activity-mobile-dark.png");
    await activity.close();
    const theme = await page.locator("html").evaluate(readTheme);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveClass(/dark/u);
    await expect(composer).toBeVisible();
    await composer.focus();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      ),
      "Generated mobile app overflows horizontally"
    );
    await page.screenshot({
      path: path.join(options.output, "generated-mobile-dark.png"),
      fullPage: true,
      animations: "disabled",
      style: "nextjs-portal { display: none !important; }",
    });
    screenshots.push("generated-mobile-dark.png");
    const toggleSidebar = page.getByRole("button", {
      name: "Toggle Sidebar",
      exact: true,
    });
    await toggleSidebar.click();
    const sidebar = page.getByRole("dialog", { name: "Sidebar", exact: true });
    await expect(
      sidebar.getByRole("link", { name: /New Chat/u })
    ).toBeVisible();
    await expect(sidebar.getByRole("img", { name: "Dev User" })).toBeVisible();
    await page.screenshot({
      path: path.join(options.output, "generated-sidebar-mobile-dark.png"),
      animations: "disabled",
      style: "nextjs-portal { display: none !important; }",
    });
    screenshots.push("generated-sidebar-mobile-dark.png");
    await page.keyboard.press("Escape");
    await expect(sidebar).toBeHidden();
    const darkTheme = await page.locator("html").evaluate(readTheme);
    if (options.createUrl !== undefined) {
      const create = await browser.newPage({
        viewport: { width: 1440, height: 1000 },
        colorScheme: "light",
      });
      create.on("pageerror", (error) => errors.push(error.message));
      create.on("console", (message) => {
        if (message.type() === "error") {
          errors.push(message.text());
        }
      });
      const url = new URL(options.createUrl);
      url.searchParams.set("preset", options.preset);
      url.searchParams.set("base", options.uiBase);
      url.searchParams.set("rtl", String(rtl));
      url.searchParams.set("pointer", "true");
      const { selection, capabilities } = parseAgentRecipe(
        await Bun.file(path.join(options.app, recipePath)).json()
      );
      const storage = capabilities.find(
        ({ source }) => source === selection.storage?.source
      );
      assert.ok(
        selection.storage && storage,
        "Generated app storage is missing"
      );
      const installation = {
        ...selection,
        storage: {
          ...selection.storage,
          source: storageDefinitionSchema.parse(storage.item.meta?.chatjs).id,
        },
      };
      url.searchParams.set("app", encodeAppPreset(installation));
      await create.goto(url.href, { waitUntil: "domcontentloaded" });
      const frame = create.frameLocator("iframe");
      const preview = frame.getByTestId("chat-preview");
      await expect(preview).toHaveAttribute("data-preset", options.preset);
      await expect(
        preview.getByRole("main").getByTestId("multimodal-input")
      ).toBeEditable();
      const previewTheme = await preview.evaluate(readTheme);
      assert.deepEqual(
        previewTheme,
        theme,
        "Create and the generated app theme tokens must agree"
      );
      await create.screenshot({
        path: path.join(options.output, "create-desktop-light.png"),
        animations: "disabled",
        caret: "initial",
      });
      screenshots.push("create-desktop-light.png");
      await create
        .getByRole("button", { name: "Get Code", exact: true })
        .first()
        .click();
      const command = await create.getByTestId("create-command").textContent();
      assert.ok(command !== null && command !== "");
      const [createCommand] = command.split(" && ");
      assert.ok(
        createCommand?.endsWith(
          ` -- --preset ${options.preset} --base ${options.uiBase} ${rtl ? "--rtl" : "--no-rtl"} --pointer`
        ),
        "Website must emit exactly the native flags exercised by generation"
      );
      const appPreset = /--app-preset (?<code>agent1_[A-Za-z0-9_-]+)/u.exec(
        createCommand
      )?.groups?.code;
      assert.ok(
        appPreset !== undefined,
        "Get Code must include the app preset"
      );
      assert.deepEqual(decodeAppPreset(appPreset), installation);
      await create.keyboard.press("Escape");
      await create
        .getByRole("button", { name: "Toggle theme", exact: true })
        .click();
      await create.setViewportSize({ width: 390, height: 844 });
      await create.emulateMedia({ colorScheme: "dark" });
      await expect(frame.getByTestId("chat-preview")).toHaveAttribute(
        "data-mode",
        "dark"
      );
      assert.deepEqual(
        await frame.getByTestId("chat-preview").evaluate(readTheme),
        darkTheme,
        "Create and generated app dark theme tokens must agree"
      );
      await create.screenshot({
        path: path.join(options.output, "create-mobile-dark.png"),
        animations: "disabled",
        caret: "initial",
      });
      screenshots.push("create-mobile-dark.png");
    }
    assert.deepEqual(
      errors,
      [],
      "Generated app/Create must not raise uncaught browser errors"
    );
    return {
      app: options.app,
      preset: options.preset,
      uploads: options.uploads,
      liveChat: options.live,
      activityStates: 7,
      highlightedCodeCopy: true,
      isolatedDatabase: true,
      theme,
      darkTheme,
      screenshots,
      errors,
      limitations: [
        "GitHub OAuth is not exercised; authentication uses the local development login route.",
        ...(options.uploads
          ? [
              "OpenRouter completion and S3 transfer require their own credentials; this case verifies installation and runtime UI only.",
            ]
          : []),
      ],
    };
  } catch (error) {
    await Promise.all(
      browser
        .contexts()
        .flatMap((context) => context.pages())
        .map(async (page, index) => {
          await page.screenshot({
            path: path.join(options.output, `failure-${index}.png`),
            fullPage: true,
          });
        })
    );
    throw error;
  } finally {
    await browser.close();
  }
};
