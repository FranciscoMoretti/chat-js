import { decodeAppPreset } from "../../../packages/registry/app-preset";
import catalogFixture from "./eve-catalog.fixture.json" with { type: "json" };
import { parseEveCatalog } from "../../../packages/registry/eve-catalog";
import { test, expect } from "@uiverify/playwright";

for (const ui of ["chat", "board"] as const) {
  test(`${ui} Setup keeps the navbar actions on one row`, async ({
    page,
    uiVerify,
  }) => {
    uiVerify.disableAutoSnapshot();
    await page.setViewportSize({ width: 1152, height: 800 });
    await page.goto(`/create?tab=setup&ui=${ui}`);
    const tabs = page.getByRole("tablist", { name: "Create workspace" });
    const theme = page.getByRole("button", {
      name: "Toggle theme",
      exact: true,
    });
    const getCode = page.getByRole("button", { name: "Get Code", exact: true });
    await expect(getCode).toBeEnabled();
    await page.evaluate(async () => await document.fonts.ready);

    const row = async (controls: (typeof tabs)[]) =>
      await Promise.all(
        controls.map(async (control) => {
          await expect(control).toBeInViewport({ ratio: 1 });
          const bounds = await control.boundingBox();
          if (bounds === null) {
            throw new Error("Expected a visible navbar control");
          }
          return bounds.y + bounds.height / 2;
        })
      );
    const expectSingleRow = async (controls: (typeof tabs)[]) => {
      const centers = await row(controls);
      expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(
        1
      );
      return Math.max(...centers);
    };

    const desktopControls = [theme, getCode, tabs];
    await expectSingleRow(desktopControls);
    if (ui === "board") {
      await uiVerify.snapshot("Setup navigation and Get Code at 1152px");
    }
    await page.setViewportSize({ width: 1024, height: 800 });
    await expectSingleRow(desktopControls);

    await page.setViewportSize({ width: 390, height: 800 });
    const actionsY = await expectSingleRow([theme, getCode]);
    const [tabsY] = await row([tabs]);
    expect(tabsY).toBeGreaterThan(actionsY);
  });
}

for (const width of [1440, 845, 390]) {
  test(`Setup provider tiles show brands, selection and descriptions at ${width}px`, async ({
    page,
    uiVerify,
  }, testInfo) => {
    uiVerify.disableAutoSnapshot();
    await page.setViewportSize({ width, height: 1000 });
    await page.route("**/api/eve-catalog", async (route) => {
      await route.fulfill({ json: parseEveCatalog(catalogFixture) });
    });
    await page.goto("/create?tab=agent");
    await expect(page.getByTestId("eve-tool/web_fetch")).toBeVisible();
    await expect(page.getByText("Loading EVE catalog…")).toBeHidden();
    const agentNav = await page
      .getByRole("navigation", { name: "Agent categories" })
      .boundingBox();
    const agentHeading = await page.locator("#agent-tool h2").boundingBox();
    await page.getByRole("tab", { name: "Setup", exact: true }).click();
    const setupNav = page.getByRole("navigation", { name: "Setup sections" });
    const setupNavBox = await setupNav.boundingBox();
    const setupHeading = await page.locator("#setup-gateway h2").boundingBox();
    expect(setupNavBox?.x).toBe(agentNav?.x);
    expect(setupNavBox?.width).toBe(agentNav?.width);
    expect(setupHeading?.x).toBe(agentHeading?.x);
    expect(setupHeading?.y).toBe(agentHeading?.y);
    if (width <= 760) {
      await expect(setupNav.getByLabel("Jump to category")).toBeVisible();
      await setupNav
        .getByLabel("Jump to category")
        .selectOption("infrastructure");
    } else {
      await setupNav
        .getByRole("link", { name: "Infrastructure", exact: true })
        .click();
    }
    const infrastructure = page.getByRole("region", { name: "Infrastructure" });
    await expect(
      infrastructure.getByRole("heading", { name: "Infrastructure" })
    ).toBeInViewport();
    await expect(
      infrastructure.getByRole("heading", { name: "Database" })
    ).toBeVisible();
    await expect(infrastructure).toContainText("DATABASE_URL");
    await uiVerify.snapshot("Chat database and file storage");
    await expect(
      page
        .getByTestId("setup-scroll")
        .getByRole("radiogroup", { name: "Sandbox", exact: true })
    ).toHaveCount(0);
    const gateway = page.getByRole("radiogroup", {
      name: "Model gateway",
      exact: true,
    });
    await expect(
      gateway.locator('[data-capability-visual="brand"]')
    ).toHaveCount(3);
    await expect
      .poll(
        async () =>
          await gateway
            .locator("img")
            .evaluateAll((images) =>
              images.every(
                (image) =>
                  image instanceof HTMLImageElement &&
                  image.complete &&
                  image.naturalWidth > 0
              )
            )
      )
      .toBe(true);
    const checkMarks = async () => {
      const marks = gateway.locator("[data-capability-visual]");
      await expect(marks).toHaveCount(await gateway.getByRole("radio").count());
      const painted = await gateway
        .locator("[data-capability-visual], [data-capability-visual] > *")
        .evaluateAll((nodes) =>
          nodes
            .filter(
              (node) =>
                getComputedStyle(node).backgroundColor !== "rgba(0, 0, 0, 0)"
            )
            .map((node) => node.closest("label")?.textContent)
        );
      expect(painted).toEqual([]);
    };
    await checkMarks();
    const tileSizes = await gateway.locator("label").evaluateAll((tiles) =>
      tiles.map((tile) => {
        const bounds = tile.getBoundingClientRect();
        return { width: bounds.width, height: bounds.height };
      })
    );
    for (const size of tileSizes) {
      expect(size.width).toBeGreaterThan(200);
      expect(size.height).toBeLessThan(size.width);
    }
    await page.getByRole("radio", { name: "OpenAI", exact: true }).check();
    await expect(
      page.getByRole("radio", { name: "OpenAI", exact: true })
    ).toBeChecked();
    const openai = gateway.getByRole("radio", { name: "OpenAI", exact: true });
    await openai.focus();
    await page.keyboard.press("ArrowRight");
    await expect(
      gateway.getByRole("radio", { name: "OpenAI Compatible", exact: true })
    ).toBeChecked();
    await page.keyboard.press("ArrowLeft");
    await expect(openai).toBeChecked();
    if (width === 1440) {
      await gateway
        .getByRole("radio", { name: "Vercel AI Gateway", exact: true })
        .hover();
    }
    await page.getByTestId("setup-scroll").evaluate((element) => {
      element.scrollTo({ top: 0 });
    });
    await uiVerify.snapshot("Setup aligned category navigation");
    await page.screenshot({ path: testInfo.outputPath("gateways.png") });
    if (width === 1440) {
      const theme = page.getByRole("button", {
        name: "Toggle theme",
        exact: true,
      });
      await theme.click();
      await checkMarks();
      await uiVerify.snapshot("Monochrome gateway marks in dark mode");
      await theme.click();
    }
    await expect(
      page.getByRole("button", { name: "Get Code", exact: true })
    ).toHaveCount(1);
    await page.getByRole("button", { name: "Get Code", exact: true }).click();
    const summary = page.getByRole("region", { name: "Selection summary" });
    await expect(
      summary.getByRole("heading", { name: "Configuration", exact: true })
    ).toBeVisible();
    await expect(summary).toContainText("OpenAI");
    await expect(summary).toContainText("PostgreSQL");
    await uiVerify.snapshot("Configuration in Get Code");
    await page.screenshot({ path: testInfo.outputPath("summary.png") });
    await page.keyboard.press("Escape");
    await expect(summary).toBeHidden();
    await page
      .getByRole("button", { name: "Toggle theme", exact: true })
      .click();
    const storage = page.getByRole("radiogroup", {
      name: "File storage",
      exact: true,
    });
    await page.getByRole("button", { name: /Show all .* providers/u }).click();
    const temporary = storage.getByRole("radio", {
      name: "No persistent storage",
      exact: true,
    });
    await temporary.check();
    await expect(temporary).toBeChecked();
    await expect(
      storage.getByRole("radio", { name: /^(?:None|In-Memory)$/u })
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Show fewer providers" }).click();
    await storage
      .getByRole("radio", { name: "Cloudflare R2", exact: true })
      .check();
    await expect(
      storage.getByRole("radio", { name: "Cloudflare R2", exact: true })
    ).toBeChecked();
    await expect
      .poll(
        async () =>
          await storage
            .locator("img")
            .evaluateAll((images) =>
              images.every(
                (image) =>
                  image instanceof HTMLImageElement &&
                  image.complete &&
                  image.naturalWidth > 0
              )
            )
      )
      .toBe(true);
    await page.locator("#setup-storage").evaluate((element) => {
      element.scrollIntoView({ block: "start" });
    });
    await expect(page.locator("#setup-storage")).toContainText(
      "S3-compatible HTTP API"
    );
    await uiVerify.snapshot("adaptive square storage dark");
    await page.screenshot({ path: testInfo.outputPath("storage.png") });
    await expect(
      page
        .getByTestId("setup-scroll")
        .getByRole("region", { name: "Observability", exact: true })
    ).toHaveCount(0);
    const platforms = page.getByRole("region", {
      name: "Platforms",
      exact: true,
    });
    await page.getByRole("checkbox", { name: "Desktop", exact: true }).check();
    const featureMarks = page.locator(
      '#setup-platforms [data-capability-visual="brand"]'
    );
    await expect(featureMarks).toHaveCount(1);
    await expect
      .poll(
        async () =>
          await featureMarks
            .locator("img")
            .evaluateAll((images) =>
              images.every(
                (image) =>
                  image instanceof HTMLImageElement &&
                  image.complete &&
                  image.naturalWidth > 0
              )
            )
      )
      .toBe(true);
    const featureSizes = await page
      .locator("#setup-platforms label")
      .evaluateAll((tiles) =>
        tiles.map((tile) => {
          const bounds = tile.getBoundingClientRect();
          return { width: bounds.width, height: bounds.height };
        })
      );
    expect(featureSizes).toHaveLength(1);
    for (const size of featureSizes) {
      expect(Math.abs(size.width - tileSizes[0].width)).toBeLessThan(1);
      expect(size.height).toBeLessThan(size.width);
    }
    await expect(
      platforms.getByText("Source: ChatJS", { exact: true })
    ).toHaveCount(0);
    await platforms.evaluate((element) => {
      element.scrollIntoView({ block: "start" });
    });
    await uiVerify.snapshot("branded Setup feature tiles dark");
    await page.screenshot({ path: testInfo.outputPath("features-dark.png") });
    if (width === 1440) {
      await page
        .getByRole("button", { name: "Toggle theme", exact: true })
        .click();
      await uiVerify.snapshot("branded Setup feature tiles light");
      await page.screenshot({
        path: testInfo.outputPath("features-light.png"),
      });
    }
    const auth = page.getByRole("region", { name: "Authentication" });
    const github = auth.getByRole("checkbox", { name: "GitHub OAuth" });
    const google = auth.getByRole("checkbox", { name: "Google OAuth" });
    const vercel = auth.getByRole("checkbox", { name: "Vercel OAuth" });
    const savedAuth = () => {
      const code = new URL(page.url()).searchParams.get("app");
      return code === null ? undefined : decodeAppPreset(code).auth;
    };
    await expect(github).toBeChecked();
    await expect(github).toBeDisabled();
    await auth.getByText("Google", { exact: true }).click();
    await expect(google).toBeChecked();
    await expect(github).toBeEnabled();
    await expect.poll(savedAuth).toEqual(["github", "google"]);
    await github.click();
    await expect(github).not.toBeChecked();
    await expect(google).toBeDisabled();
    await expect.poll(savedAuth).toEqual(["google"]);
    await vercel.press("Space");
    await expect(vercel).toBeChecked();
    await expect.poll(savedAuth).toEqual(["google", "vercel"]);
    await auth.getByText("Vercel", { exact: true }).click();
    await expect(vercel).not.toBeChecked();
    await auth.scrollIntoViewIfNeeded();
    await expect(auth.locator('[data-capability-visual="brand"]')).toHaveCount(
      3
    );
    await uiVerify.snapshot("authentication provider cards");
    await auth.screenshot({ path: testInfo.outputPath("authentication.png") });
    await expect.poll(savedAuth).toEqual(["google"]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true);
    if (width === 1440) {
      await page.getByRole("button", { name: "Get Code", exact: true }).click();
      await page
        .getByRole("dialog", { name: "Create your ChatJS app" })
        .getByText("After installation", { exact: true })
        .click();
      const checklist = page.getByLabel("Environment and access");
      await expect(
        checklist.getByText("OPENAI_API_KEY", { exact: true })
      ).toBeVisible();
      await uiVerify.snapshot("Chat requirements after installation");
    }
  });
}

test("storage port survives editing and reopening the create URL", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.goto("/create");
  await page.getByRole("tab", { name: "Setup", exact: true }).click();
  await page.getByRole("button", { name: /Show all .* providers/u }).click();
  await page.getByRole("radio", { name: "FTP", exact: true }).check();
  const port = page.getByRole("spinbutton", { name: "Storage port" });
  await port.fill("2121");
  await expect
    .poll(() => {
      const app = new URL(page.url()).searchParams.get("app");
      return app === null
        ? undefined
        : decodeAppPreset(app).storage?.options.port;
    })
    .toBe(2121);
  await page.reload();
  await page.getByRole("tab", { name: "Setup", exact: true }).click();
  await expect(port).toHaveValue("2121");
  await port.scrollIntoViewIfNeeded();
  await uiVerify.snapshot("FTP storage settings");
});

test("Create restores the selected tab from the URL and browser history", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.route("**/api/eve-catalog", async (route) => {
    await route.fulfill({ json: parseEveCatalog(catalogFixture) });
  });

  await page.goto("/create?tab=setup");
  const setup = page.getByRole("tab", { name: "Setup", exact: true });
  const plugins = page.getByRole("tab", { name: "Plugins", exact: true });
  const appearance = page.getByRole("tab", { name: "Appearance", exact: true });
  await expect(setup).toHaveAttribute("aria-selected", "true");

  await page.getByRole("tab", { name: "App", exact: true }).click();
  await plugins.click();
  await expect(page).toHaveURL(/tab=plugins/u);
  await page.goBack();
  await expect(
    page.getByRole("tab", { name: "Interface", exact: true })
  ).toHaveAttribute("aria-selected", "true");
  await page.goBack();
  await expect(setup).toHaveAttribute("aria-selected", "true");
  await page.goForward();
  await page.goForward();
  await expect(plugins).toHaveAttribute("aria-selected", "true");
  await page.reload();
  await expect(plugins).toHaveAttribute("aria-selected", "true");

  await appearance.click();
  await expect(page).toHaveURL(/tab=appearance/u);
  await page.goto("/create?tab=unknown");
  await expect(
    page.getByRole("tab", { name: "Interface", exact: true })
  ).toHaveAttribute("aria-selected", "true");
});

for (const width of [390, 1280]) {
  test(`Create navigation keeps registry and preview actions separate at ${width}px`, async ({
    page,
    uiVerify,
  }) => {
    uiVerify.disableAutoSnapshot();
    await page.setViewportSize({ width, height: 840 });
    await page.route("**/api/eve-catalog", async (route) => {
      await route.fulfill({ json: parseEveCatalog(catalogFixture) });
    });
    await page.goto("/create");
    const button = page.getByRole("button", {
      name: "Registries",
      exact: true,
    });
    const divider = page.locator(".create-registry-separator");
    await button.hover();
    const bounds = await divider.boundingBox();
    const trigger = await button.boundingBox();
    if (!bounds || !trigger) {
      throw new Error("Missing Create controls");
    }
    expect(bounds.x + bounds.width).toBeLessThan(trigger.x);
    await uiVerify.snapshot("Registry hover excludes separator");
    await divider.click();
    await expect(page.getByRole("dialog", { name: "Registries" })).toBeHidden();
    await button.click();
    await expect(
      page.getByRole("dialog", { name: "Registries" })
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(button).toBeFocused();
    const steps = page.getByRole("navigation", { name: "Configuration steps" });
    const advanceTo = async (title: string) => {
      await steps
        .getByRole("button", { name: `Next, ${title}`, exact: true })
        .click();
    };
    await advanceTo("Appearance");
    await advanceTo("Plugins");
    await advanceTo("Agent");
    await expect(page.locator(".create-settings")).toBeFocused();
    await expect(page.locator("#agent-tool h2")).toBeInViewport();
    await advanceTo("Connections");
    await expect(page.locator("#agent-connection h2")).toBeInViewport();
    await expect(page.locator("iframe[title=Preview]")).toBeHidden();
    await uiVerify.snapshot("Agent selections with workspace navigation");
    await page.getByRole("tab", { name: "Setup", exact: true }).click();
    await steps.getByRole("button", { name: "Next, Infrastructure" }).click();
    await expect(page.locator("#setup-infrastructure h2")).toBeInViewport();
    await expect(page.locator("#setup-infrastructure h2")).toBeFocused();
    await page.getByRole("tab", { name: "Agent", exact: true }).click();
    await expect(page.locator("#agent-connection h2")).toBeInViewport();
    await steps.getByRole("button", { name: "Previous, Tools" }).click();
    await expect(page.locator("#agent-tool h2")).toBeInViewport();
    await page.getByRole("tab", { name: "App", exact: true }).click();
    await expect(
      page.getByRole("tab", { name: "Plugins", exact: true })
    ).toHaveAttribute("aria-selected", "true");
  });
}

test("filtering selected capabilities resets a restored category", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.route("**/api/eve-catalog", async (route) => {
    await route.fulfill({ json: parseEveCatalog(catalogFixture) });
  });
  await page.goto("/create?tab=agent");
  const sandbox = page.getByRole("link", { name: "Sandbox", exact: true });
  await expect(page.getByTestId("eve-tool/web_fetch")).toBeVisible();
  await sandbox.click();
  await expect(sandbox).toHaveAttribute("aria-current", "location");
  await page.getByRole("button", { name: "Channels", exact: true }).click();
  await page.getByRole("button", { name: "Back to Agent" }).click();
  await expect(page.locator("#agent-sandbox h2")).toBeInViewport();
  await page.getByRole("tab", { name: "Setup", exact: true }).click();
  await page.getByRole("tab", { name: "Agent", exact: true }).click();
  await expect(sandbox).toHaveAttribute("aria-current", "location");
  await page.getByRole("button", { name: /^Selected ·/u }).click();
  await expect(page.locator("#agent-tool h2")).toBeInViewport();
  await expect(
    page.getByRole("button", { name: "Agent presets" })
  ).toBeVisible();
  await uiVerify.snapshot(
    "Selected capabilities start at Tools after returning to Agent"
  );
});

test("Short phones can reach appearance, plugins and the install action", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/create");
  await page.getByRole("tab", { name: "Appearance" }).click();
  const content = page.locator(
    '.create-sidebar-panel [data-slot="card-content"]'
  );
  await expect(content).toHaveCSS("overflow-y", "auto");
  await content.hover();
  await page.mouse.wheel(0, 1000);
  await expect
    .poll(async () => await content.evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);
  await uiVerify.snapshot("Scrollable appearance settings on a short phone");
  await page.getByRole("tab", { name: "Plugins" }).click();
  const search = page.getByRole("searchbox", { name: "Find a plugin" });
  await search.fill("Feedback");
  await expect(
    page.getByRole("checkbox", { name: "Feedback", exact: true })
  ).toBeInViewport();
  await page.getByRole("button", { name: "Collapse preview" }).click();
  await expect(page.getByTestId("preview-viewport")).toBeHidden();
  await page.setViewportSize({ width: 667, height: 375 });
  await expect(page.getByTestId("preview-viewport")).toBeInViewport();
  await uiVerify.snapshot("Preview restored after rotating a short phone");
  await page.setViewportSize({ width: 375, height: 667 });
  await page.getByRole("button", { name: "Show preview" }).click();
  await expect(page.getByTestId("preview-viewport")).toBeInViewport();
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Copy Command", exact: true })
  ).toBeInViewport({ ratio: 1 });
  await uiVerify.snapshot("Visible install action on a short phone");
});

test("Setup actions stay reachable with enlarged text in both orientations", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.goto("/create?tab=setup");
  const action = page.getByRole("button", { name: "Get Code", exact: true });
  await expect(action).toBeEnabled();
  await page.addStyleTag({ content: "html { font-size: 200%; }" });
  const checkHeader = async (width: number, height: number) => {
    await page.setViewportSize({ width, height });
    await expect(action).toBeInViewport({ ratio: 1 });
    await expect(
      page.getByRole("button", { name: "Registries", exact: true })
    ).toBeInViewport({ ratio: 1 });
    await expect(
      page.getByRole("button", { name: "Toggle theme" })
    ).toBeInViewport({ ratio: 1 });
    await action.click({ trial: true });
  };
  await checkHeader(320, 780);
  await checkHeader(640, 360);
  await checkHeader(1001, 800);
  await uiVerify.snapshot("Setup header at double text size");
});

test("Workspace and app tabs keep keyboard focus and selection independent", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1280, height: 840 });
  await page.goto("/create?tab=plugins");
  const workspace = page.getByRole("tablist", { name: "Create workspace" });
  const settings = page.getByRole("tablist", { name: "App settings" });
  const app = workspace.getByRole("tab", { name: "App", exact: true });
  const agent = workspace.getByRole("tab", { name: "Agent", exact: true });
  const plugins = settings.getByRole("tab", { name: "Plugins" });
  const appearance = settings.getByRole("tab", { name: "Appearance" });
  await expect(plugins).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".create-root")).toHaveAttribute(
    "aria-busy",
    "false"
  );
  await app.press("ArrowRight");
  await expect(agent).toBeFocused();
  await expect(app).toHaveAttribute("aria-selected", "true");
  await uiVerify.snapshot("Workspace focus with App and Plugins selected");
  await plugins.press("ArrowLeft");
  await expect(appearance).toBeFocused();
  await expect(plugins).toHaveAttribute("aria-selected", "true");
  await appearance.press("Enter");
  await expect(appearance).toHaveAttribute("aria-selected", "true");
  await expect(app).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("tabpanel", { name: "Appearance", exact: true })
  ).toBeVisible();
  await app.press("ArrowRight");
  await agent.press("Enter");
  await expect(settings).toBeHidden();
  await agent.press("ArrowLeft");
  await app.press("Enter");
  await expect(appearance).toHaveAttribute("aria-selected", "true");
});

test("Unsupported preview can be reset on a short phone", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 390, height: 584 });
  await page.goto("/create?template=vite");
  const reset = page.getByRole("button", { name: "Use Base UI and Next.js" });
  await expect(reset).toBeInViewport({ ratio: 1 });
  await uiVerify.snapshot("Short phone preview recovery");
  await reset.click();
  await expect(page.getByTestId("preview-viewport")).toBeInViewport();
});
