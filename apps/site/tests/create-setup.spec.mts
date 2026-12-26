import sitePackage from "../package.json" with { type: "json" };
import { commandAppPreset } from "./create-fixtures.mts";
import {
  decodeAppPreset,
  encodeAppPreset,
} from "../../../packages/registry/app-preset";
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

test("an imported restricted Board stays restricted until explicitly changed", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  const preset = encodeAppPreset({
    app: { kind: "board", backend: "managed" },
    gateway: "vercel",
    plugins: [],
    tools: [],
    restrictAccess: true,
  });
  await page.goto(`/create?tab=setup&app=${preset}`);
  const restrict = page.getByRole("checkbox", { name: "Restrict access" });
  await expect(restrict).toBeChecked();
  const getCode = page.getByRole("button", { name: "Get Code", exact: true });
  await getCode.click();
  const command = page.getByTestId("create-command");
  if (sitePackage.config.publishedCliSupportsRestrictedAccess) {
    expect(commandAppPreset(await command.textContent()).restrictAccess).toBe(
      true
    );
    await page.keyboard.press("Escape");
  } else {
    await expect(page.getByRole("dialog")).toContainText(
      "This CLI release cannot create a restricted app."
    );
    await expect(command).not.toContainText("--app-preset");
    await expect(page.getByTestId("app-preset-code")).toHaveText(
      "Complete setup first"
    );
    await uiVerify.snapshot("Restricted Board export requires CLI support");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Review authentication" })
      .click();
    await expect(restrict).toBeInViewport();
  }
  await restrict.click();
  await getCode.click();
  await expect(command).toContainText("--app-preset");
  const code = (await page.getByTestId("app-preset-code").textContent()) ?? "";
  expect(code).toMatch(/^agent1_/u);
  await expect(command).toContainText(code);
  expect(
    commandAppPreset(await command.textContent()).restrictAccess
  ).toBeUndefined();
});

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
    const agentHeading = await page.locator("#agent-model h2").boundingBox();
    await page.getByRole("tab", { name: "Setup", exact: true }).click();
    const setupNav = page.getByRole("navigation", { name: "Setup sections" });
    const setupNavBox = await setupNav.boundingBox();
    const setupHeading = await page.locator("#setup-hosting h2").boundingBox();
    expect(setupNavBox?.x).toBe(agentNav?.x);
    expect(setupNavBox?.width).toBe(agentNav?.width);
    expect(setupHeading?.x).toBe(agentHeading?.x);
    expect(setupHeading?.y).toBe(agentHeading?.y);
    const goToSection = async (title: string) => {
      await (width <= 760
        ? setupNav.getByLabel("Jump to category").selectOption({ label: title })
        : setupNav.getByRole("link", { name: title, exact: true }).click());
      await expect(
        page.getByRole("heading", { name: title, exact: true })
      ).toBeInViewport();
    };
    await goToSection("Database");
    const infrastructure = page.getByRole("region", { name: "Database" });
    await expect(
      infrastructure.getByRole("heading", { name: "Database" })
    ).toBeVisible();
    await expect(infrastructure).toContainText("DATABASE_URL");
    await uiVerify.snapshot("Chat database and file storage");
    await expect(
      page
        .getByTestId("setup-scroll")
        .getByRole("radiogroup", { name: "Sandbox", exact: true })
    ).toHaveCount(1);
    await page.getByRole("tab", { name: "Agent", exact: true }).click();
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
    await page.getByTestId("agent-scroll").evaluate((element) => {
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
    await page.getByRole("tab", { name: "Setup", exact: true }).click();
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
    await page
      .getByLabel("Storage bucket", { exact: true })
      .fill("preview-files");
    await expect(
      page
        .getByTestId("setup-scroll")
        .getByRole("region", { name: "Observability", exact: true })
    ).toHaveCount(0);
    await goToSection("Authentication");
    const auth = page.getByRole("region", { name: "Authentication" });
    await uiVerify.snapshot("Setup authentication dark");
    await page.screenshot({
      path: testInfo.outputPath("authentication-dark.png"),
    });
    if (width === 1440) {
      await page
        .getByRole("button", { name: "Toggle theme", exact: true })
        .click();
      await uiVerify.snapshot("Setup authentication light");
      await page.screenshot({
        path: testInfo.outputPath("authentication-light.png"),
      });
    }
    const restrict = auth.getByRole("checkbox", { name: "Restrict access" });
    if (sitePackage.config.publishedCliSupportsRestrictedAccess) {
      await expect(restrict).not.toBeChecked();
      await restrict.click();
      await expect(auth).toContainText("AUTH_ALLOWED_DOMAINS");
      await expect
        .poll(() => {
          const code = new URL(page.url()).searchParams.get("app");
          return code === null
            ? undefined
            : decodeAppPreset(code).restrictAccess;
        })
        .toBe(true);
      await uiVerify.snapshot("Restricted authentication");
      await page.screenshot({
        path: testInfo.outputPath("authentication-restricted.png"),
      });
      await restrict.click();
      await expect(restrict).not.toBeChecked();
    } else {
      await expect(restrict).toHaveCount(0);
    }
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
      const preset = commandAppPreset(
        await page.getByTestId("create-command").textContent()
      );
      expect(preset.auth).toEqual(["google"]);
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
  const plugins = page.getByRole("tab", { name: "Features", exact: true });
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
    await advanceTo("Features");
    await advanceTo("Agent");
    await expect(page.locator("#agent-model h2")).toBeInViewport();
    await expect(page.locator(".create-settings")).toBeFocused();
    await advanceTo("Tools");
    await expect(page.locator("#agent-tool h2")).toBeInViewport();
    await advanceTo("Connections");
    await expect(page.locator("#agent-connection h2")).toBeInViewport();
    await expect(page.locator("iframe[title=Preview]")).toBeHidden();
    await uiVerify.snapshot("Agent selections with workspace navigation");
    await page.getByRole("tab", { name: "Setup", exact: true }).click();
    await advanceTo("Authentication");
    await expect(page.locator("#setup-authentication h2")).toBeFocused();
    await advanceTo("Workflows");
    await expect(page.locator("#setup-workflows h2")).toBeInViewport();
    await expect(page.locator("#setup-workflows h2")).toBeFocused();
    await page.getByRole("tab", { name: "Agent", exact: true }).click();
    await expect(page.locator("#agent-connection h2")).toBeInViewport();
    await steps.getByRole("button", { name: "Previous, Tools" }).click();
    await expect(page.locator("#agent-tool h2")).toBeInViewport();
    await page.getByRole("tab", { name: "App", exact: true }).click();
    await expect(
      page.getByRole("tab", { name: "Features", exact: true })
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
  const skills = page.getByRole("link", { name: "Skills", exact: true });
  await expect(page.getByTestId("eve-tool/web_fetch")).toBeVisible();
  await skills.click();
  await expect(skills).toHaveAttribute("aria-current", "location");
  await page.getByRole("button", { name: "Channels", exact: true }).click();
  await page.getByRole("button", { name: "Back to Agent" }).click();
  await expect(page.locator("#agent-skill h2")).toBeInViewport();
  await page.getByRole("tab", { name: "Setup", exact: true }).click();
  await page.getByRole("tab", { name: "Agent", exact: true }).click();
  await expect(skills).toHaveAttribute("aria-current", "location");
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
  await page.getByRole("tab", { name: "Features" }).click();
  const search = page.getByRole("searchbox", { name: "Find a feature" });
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
  const plugins = settings.getByRole("tab", { name: "Features" });
  const appearance = settings.getByRole("tab", { name: "Appearance" });
  await expect(plugins).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".create-root")).toHaveAttribute(
    "aria-busy",
    "false"
  );
  await app.press("ArrowRight");
  await expect(agent).toBeFocused();
  await expect(app).toHaveAttribute("aria-selected", "true");
  await uiVerify.snapshot("Workspace focus with App and Features selected");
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

for (const { tab, last, next } of [
  { tab: "agent", last: "Instructions", next: "Channels" },
  { tab: "setup", last: "Sandbox", next: "Get Code" },
]) {
  test(`${tab} keeps the current category visible when scrolling a short window`, async ({
    page,
    uiVerify,
  }) => {
    uiVerify.disableAutoSnapshot();
    await page.setViewportSize({ width: 1120, height: 540 });
    await page.route("**/api/eve-catalog", async (route) => {
      await route.fulfill({ json: parseEveCatalog(catalogFixture) });
    });
    await page.goto(`/create?tab=${tab}`);
    const nav = page.getByRole("navigation", {
      name: tab === "agent" ? "Agent categories" : "Setup sections",
    });
    const first = nav.getByRole("link").first();
    const end = nav.getByRole("link", { name: last, exact: true });
    await expect(end).toBeVisible();
    await expect(page.getByText("Loading EVE catalog…")).toBeHidden();
    const editor = page.getByTestId(`${tab}-scroll`);
    await editor.evaluate((el) => {
      el.scrollTo({ top: el.scrollHeight });
    });
    await expect(end).toHaveAttribute("aria-current", "location");
    await expect(end).toBeInViewport({ ratio: 1 });
    await expect(
      nav.getByText(tab === "agent" ? "Agent settings" : "Project setup", {
        exact: true,
      })
    ).toBeInViewport();
    await expect(
      page.getByRole("button", { name: `Next, ${next}`, exact: true })
    ).toBeVisible();
    await uiVerify.snapshot(`${tab} navigation at the final category`);
    await editor.evaluate((el) => {
      el.scrollTo({ top: 0 });
    });
    await expect(first).toHaveAttribute("aria-current", "location");
    await expect(first).toBeInViewport({ ratio: 1 });
  });
}

test("External providers retain their addresses through sharing, export and removal", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  const url = "https://studio.example/r/registry.json";
  const gateway = url.replace("registry.json", "openai-gateway.json");
  const sandbox = url.replace("registry.json", "docker-sandbox.json");
  const model = "studio-chat";
  const description = "Route chat requests through your Studio account.";
  const studioGateway = {
    address: gateway,
    name: "openai-gateway",
    title: "Studio Gateway",
    description,
    definition: {
      contractVersion: 1,
      id: "openai",
      kind: "gateway",
      capabilities: { image: false, video: false },
      envRequirements: [{ options: [["STUDIO_API_KEY"]] }],
      optionalEnv: [],
      defaults: {
        curatedDefaults: [model],
        disabledModels: [],
        providerOrder: [],
        roles: { fast: model, balanced: model, smart: model },
        workflows: {
          chat: model,
          title: model,
          pdf: model,
          chatImageCompatible: model,
        },
      },
    },
  };
  const items = [
    studioGateway,
    {
      ...studioGateway,
      address: url.replace("registry.json", "backup-gateway.json"),
      name: "backup-gateway",
      title: "Backup Gateway",
      description: "   ",
      definition: { ...studioGateway.definition, id: "backup" },
    },
    {
      address: sandbox,
      name: "docker-sandbox",
      title: "Studio Sandbox",
      description: "External provider",
      definition: {
        contractVersion: 1,
        id: "docker",
        kind: "sandbox",
        capabilities: {
          runtimes: [],
          cleanup: "eve-session",
          cancellation: "eve",
        },
        envRequirements: [],
      },
    },
  ].map((item) => ({
    ...item,
    source: "Studio",
    dependencies: [],
  }));
  await page.route("**/api/eve-catalog", async (route) => {
    await route.fulfill({ json: parseEveCatalog(catalogFixture) });
  });
  await page.route("**/api/external-registry?*", async (route) => {
    await route.fulfill({
      json: {
        title: "Studio",
        chatjs: items,
        listed: items.map((item) => item.address),
        eve: [],
        skipped: 0,
      },
    });
  });
  const original = "openai/gpt-5-mini";
  const agent = {
    model: original,
    modelIds: [original],
    compaction: { model: original },
    defaultTools: true,
    approval: "never" as const,
    reasoning: "provider-default" as const,
  };
  const preset = encodeAppPreset({
    tools: [],
    plugins: [],
    gateway: "vercel",
    sandbox: "default",
    agent,
  });
  await page.goto(`/create?tab=agent&app=${preset}`);
  const registries = page.getByRole("button", {
    name: "Registries",
    exact: true,
  });
  await registries.click();
  await page
    .getByRole("region", { name: "External registries" })
    .getByRole("button", { name: "Add registry" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Add registry" });
  await dialog.getByLabel("Registry index URL").fill(url);
  await dialog
    .getByRole("button", { name: "Add registry", exact: true })
    .click();
  await expect(dialog).toBeHidden();
  await page.keyboard.press("Escape");
  const external = page.getByRole("radio", { name: "Studio Gateway" });
  const tile = page.locator("label").filter({ has: external });
  await expect(tile).toContainText(description);
  await expect(tile).not.toContainText("studio.example");
  const backup = page.getByRole("radio", { name: "Backup Gateway" });
  await expect(page.locator("label").filter({ has: backup })).toContainText(
    "External gateway"
  );
  await external.check();
  await expect(external).toBeChecked();
  await expect(page.getByText(description, { exact: true })).toHaveCount(1);
  await uiVerify.snapshot("External model gateway in Agent");
  await expect
    .poll(
      () =>
        decodeAppPreset(new URL(page.url()).searchParams.get("app") ?? "")
          .gateway
    )
    .toBe(gateway);
  const boardUrl = new URL(page.url());
  boardUrl.searchParams.set("ui", "board");
  await page.getByRole("tab", { name: "Setup", exact: true }).click();
  const environment = page.getByRole("radio", { name: "Studio Sandbox" });
  await environment.check();
  await expect(environment).toBeChecked();
  await uiVerify.snapshot("External sandbox in Setup");
  await expect
    .poll(
      () =>
        decodeAppPreset(new URL(page.url()).searchParams.get("app") ?? "")
          .sandbox
    )
    .toBe(sandbox);
  await page.reload();
  await expect(environment).toBeChecked();
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const recipe = commandAppPreset(
    await page.getByTestId("create-command").textContent()
  );
  expect(recipe.gateway).toBe(gateway);
  expect(recipe.agent?.modelIds).toBeUndefined();
  expect(recipe.agent?.compaction).toBeUndefined();
  expect(recipe.sandbox).toBe(sandbox);
  await page.keyboard.press("Escape");
  await registries.click();
  await page
    .getByRole("button", { name: "Remove Studio", exact: true })
    .click();
  const removal = page.getByRole("alertdialog");
  await expect(removal).toContainText("2 selected items");
  await removal
    .getByRole("button", { name: "Remove registry", exact: true })
    .click();
  await expect
    .poll(() =>
      decodeAppPreset(new URL(page.url()).searchParams.get("app") ?? "")
    )
    .toMatchObject({ gateway: "vercel", sandbox: "default", agent });
  await page.goto(boardUrl.href);
  await expect(external).toBeChecked();
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const boardRecipe = commandAppPreset(
    await page.getByTestId("create-command").textContent()
  );
  expect(boardRecipe.app?.kind).toBe("board");
  expect(boardRecipe.gateway).toBe(gateway);
  expect(boardRecipe.sandbox).toBeUndefined();
  await page.keyboard.press("Escape");
  await registries.click();
  await expect(page.getByText("Add a capability by address")).toHaveCount(0);
  await expect(
    page
      .getByRole("region", { name: "External registries" })
      .getByText("1 selected", { exact: true })
  ).toBeVisible();
  await uiVerify.snapshot("Board manages external registries");
  await page.screenshot({ path: testInfo.outputPath("board-registry.png") });
  const removeStudio = async () => {
    await page
      .getByRole("button", { name: "Remove Studio", exact: true })
      .click();
    await expect(removal).toContainText("1 selected item");
    await removal
      .getByRole("button", { name: "Remove registry", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Remove Studio", exact: true })
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
  };
  await removeStudio();
  await expect(external).toHaveCount(0);
  await expect
    .poll(
      () =>
        decodeAppPreset(new URL(page.url()).searchParams.get("app") ?? "")
          .gateway
    )
    .toBe("vercel");

  // Reopen the original shared draft and remove its gateway while no web app is active.
  boardUrl.searchParams.set("ui", "chat");
  boardUrl.searchParams.set("tab", "app");
  await page.goto(boardUrl.href);
  await page.getByRole("radio", { name: "No web app", exact: true }).check();
  await registries.click();
  await removeStudio();
  await page.getByRole("radio", { name: "Chat", exact: true }).check();
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const restored = commandAppPreset(
    await page.getByTestId("create-command").textContent()
  );
  expect(restored.registrySources).toBeUndefined();
  expect(restored.gateway).toBe("vercel");
  expect(restored.agent).toMatchObject(agent);
});

test("Board accepts compatible external plugins independently of registry tools", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  const url = "https://studio.example/r/registry.json";
  const plugins = ["board", "chat"].map((app) => ({
    name: `extra-${app}`,
    address: new URL(`${app}.json`, url).href,
    title: `Extra for ${app}`,
    source: "Studio",
    description: "An external plugin",
    dependencies: [],
    definition: {
      kind: "plugin",
      contractVersion: 4,
      id: "extra",
      files: ["chatjs/plugins/extra/chat.slots.tsx"],
      requiresApp: app,
    },
  }));
  await page.route("**/api/eve-catalog", async (route) => {
    await route.fulfill({ json: parseEveCatalog(catalogFixture) });
  });
  await page.route("**/api/external-registry?*", async (route) => {
    await route.fulfill({
      json: {
        title: "Studio",
        chatjs: plugins,
        listed: plugins.map((item) => item.address),
        eve: [],
        skipped: 0,
      },
    });
  });
  const preset = encodeAppPreset({
    app: { kind: "board", backend: "managed" },
    gateway: "vercel",
    plugins: [],
    tools: [],
    registrySources: [{ url }],
  });
  await page.goto(`/create?tab=agent&app=${preset}`);
  const extra = page.getByRole("checkbox", {
    name: "Extra for board (Studio)",
    exact: true,
  });
  await extra.check();
  await expect(extra).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Extra for chat (Studio)" })
  ).toHaveCount(0);
  await uiVerify.snapshot("Board external plugin selection");
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const recipe = commandAppPreset(
    await page.getByTestId("create-command").textContent()
  );
  expect(recipe.plugins).toEqual([plugins[0].address]);
  expect(recipe.tools).toEqual([]);
});
