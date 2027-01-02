import { test, expect } from "@uiverify/playwright";
import type { Page } from "playwright/test";
import catalogFixture from "./eve-catalog.fixture.json" with { type: "json" };
import {
  parseEveCatalog,
  parseSkillsCatalog,
} from "../../../packages/registry/eve-catalog";
import {
  decodeAppPreset,
  encodeAppPreset,
} from "../../../packages/registry/app-preset";
import { installationSelectionSchema } from "../../../packages/registry/installation";
import { commandAppPreset } from "./create-fixtures.mts";
import { eveDefaultToolIds } from "../../../packages/registry/agent-configuration";

const jumpToCategory = async (
  page: Page,
  width: number,
  title: string,
  id: string
) => {
  await (width <= 760
    ? page
        .getByRole("navigation", { name: "Agent categories" })
        .getByLabel("Jump to category")
        .selectOption(id)
    : page
        .getByRole("navigation", { name: "Agent categories" })
        .getByRole("link", { name: title, exact: true })
        .click());
};

for (const width of [1440, 845, 390]) {
  test(`Agent authoring exports native settings without a chat preview at ${width}px`, async ({
    page,
    uiVerify,
  }, testInfo) => {
    uiVerify.disableAutoSnapshot();
    await page.setViewportSize({ width, height: 1000 });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/api/eve-catalog", async (route) => {
      await route.fulfill({ json: parseEveCatalog(catalogFixture) });
    });
    await page.route("**/api/skills-catalog?q=react", async (route) => {
      await route.fulfill({
        json: parseSkillsCatalog({
          items: [
            {
              name: "vercel-labs/agent-skills/vercel-react-best-practices",
              title: "React best practices",
              description: "React and Next.js performance guidance.",
            },
          ],
        }),
      });
    });
    await page.route("**/capability-icons/notion.svg", async (route) => {
      await route.fulfill({ status: 503, body: "" });
    });
    // Editing a model preserves the other imported settings.
    const initial = installationSelectionSchema.parse({
      gateway: "vercel",
      storage: { source: "vercel-blob" },
      app: {
        kind: "chat",
        modelIds: ["openai/gpt-5-mini", "openai/gpt-5-nano"],
      },
      agent: {
        model: "openai/gpt-5-mini",
        reasoning: "high",
        compaction: { model: "openai/gpt-5-nano" },
      },
    });
    await page.goto(`/create?tab=agent&app=${encodeAppPreset(initial)}`);
    await expect(page.locator('iframe[title="Preview"]')).toBeHidden();
    await expect(
      page.getByRole("heading", { name: "Build your agent" })
    ).toBeVisible();
    await expect(
      page.getByRole("textbox", { name: "Instructions", exact: true })
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Add skill", exact: true })
    ).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: "ChatJS memory", exact: true })
    ).toHaveCount(0);
    /* oxlint-disable eslint/no-await-in-loop -- Each action must save its selection before the next action changes the same preset. */
    for (const [name, id] of [
      ["Tavily", "connection/tavily"],
      ["Firecrawl", "connection/firecrawl"],
      ["Notion", "connection/notion"],
    ]) {
      const choice = page.getByRole("checkbox", {
        name: `${name} (${id})`,
        exact: true,
      });
      await choice.click();
      await expect(choice).toBeChecked();
      await expect
        .poll(() => {
          const code = new URL(page.url()).searchParams.get("app");
          if (code === null) {
            return false;
          }
          const selection = decodeAppPreset(code);
          return selection.eve?.includes(id);
        })
        .toBe(true);
    }
    /* oxlint-enable eslint/no-await-in-loop */
    await expect(
      page
        .getByTestId("eve-connection/notion")
        .locator("[data-capability-visual]")
    ).toHaveAttribute("data-capability-visual", "category");
    await expect(
      page.getByRole("textbox", { name: "Model ID", exact: true })
    ).toHaveValue("openai/gpt-5-mini");
    await expect(page.getByLabel("Reasoning effort")).toHaveValue("high");
    await expect(
      page.getByText("Advanced settings", { exact: true })
    ).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: "Specialists", exact: true })
    ).toHaveCount(0);
    await expect(page.getByLabel("EVE category", { exact: true })).toHaveCount(
      0
    );
    const catalog = page.getByRole("region", {
      name: "EVE catalog",
      exact: true,
    });
    await Promise.all(
      [
        "Tools",
        "Connections",
        "Skills",
        "Extensions",
        "Memory",
        "Observability",
      ].map(async (title) => {
        await expect(
          catalog.getByRole("heading", { name: title, exact: true })
        ).toHaveCount(1);
      })
    );
    await catalog
      .getByRole("checkbox", {
        name: "Braintrust (instrumentation/braintrust)",
        exact: true,
      })
      .check();
    await jumpToCategory(page, width, "Observability", "instrumentation");
    const observability = catalog.getByRole("region", {
      name: "Observability",
      exact: true,
    });
    await expect(
      observability.getByRole("link", { name: "Vercel Agent Runs" })
    ).toBeVisible();
    if (width === 1440) {
      await uiVerify.snapshot("observability with Vercel Agent Runs default");
      await page.screenshot({ path: testInfo.outputPath("observability.png") });
    }
    await expect(
      catalog.getByTestId("eve-tool/bash").getByRole("checkbox")
    ).toBeChecked();
    await expect(page.getByLabel("Search EVE catalog")).toHaveCount(0);
    await expect(page.getByLabel("Capability source")).toHaveCount(0);
    const scroll = page.getByTestId("agent-scroll");
    await scroll.evaluate((element) => {
      element.scrollTo(0, 0);
    });
    await page.getByTestId("capability-list").evaluate((element) => {
      element.scrollTo(0, 0);
    });
    await uiVerify.snapshot(
      "agent catalog with local logos and category fallback"
    );
    await page.screenshot({ path: testInfo.outputPath("agent.png") });
    await page
      .getByRole("region", { name: "EVE catalog", exact: true })
      .scrollIntoViewIfNeeded();
    await page
      .getByRole("checkbox", {
        name: "Linear (connection/linear)",
        exact: true,
      })
      .check();
    await jumpToCategory(page, width, "Connections", "connection");
    await uiVerify.snapshot("agent native catalog connections");
    await page.screenshot({ path: testInfo.outputPath("connections.png") });
    await jumpToCategory(page, width, "Memory", "memory");
    await page
      .getByRole("checkbox", { name: "File memory (memory/file)", exact: true })
      .check();
    await expect(
      page.getByText(/does not automatically delete provider memory/u)
    ).toBeVisible();
    await uiVerify.snapshot("agent native memory retention");
    await (width <= 760
      ? page.getByLabel("Jump to category").selectOption("channels")
      : page.getByRole("button", { name: "Channels", exact: true }).click());
    const channels = page.getByRole("region", { name: "Messaging channels" });
    await channels
      .getByRole("checkbox", { name: "Slack", exact: true })
      .check();
    await expect(channels.getByTestId("eve-channel/web")).toHaveCount(0);
    await expect(
      page.getByTestId("eve-channel/slack").locator("img")
    ).toHaveJSProperty("complete", true);
    expect(
      await page
        .getByTestId("eve-channel/slack")
        .locator("img")
        .evaluate((image: HTMLImageElement) => image.naturalWidth)
    ).toBeGreaterThan(0);
    await uiVerify.snapshot("agent native channels and composition");
    await page.screenshot({ path: testInfo.outputPath("channels.png") });
    await page.getByRole("button", { name: "Back to Agent" }).click();
    await jumpToCategory(page, width, "Tools", "tool");
    const attachment = catalog.getByRole("checkbox", {
      name: "Attach workspace file",
      exact: true,
    });
    await expect(
      page.getByLabel("Source: ChatJS", { exact: true })
    ).toHaveCount(0);
    await catalog
      .getByRole("button", { name: "About Attach workspace file" })
      .click();
    const attachmentDetails = page.getByRole("dialog");
    await expect(attachmentDetails).toHaveCSS("animation-name", "none");
    await expect(attachmentDetails.getByLabel("Source: ChatJS")).toBeVisible();
    await expect(
      attachmentDetails.getByText("Requires ChatJS", { exact: true })
    ).toBeVisible();
    await uiVerify.snapshot("capability source and documentation details");
    await page.screenshot({ path: testInfo.outputPath("details.png") });
    await page.keyboard.press("Escape");
    await expect(attachmentDetails).toBeHidden();
    await expect(attachment).not.toBeChecked();
    const selectedTools = () => {
      const code = new URL(page.url()).searchParams.get("app");
      return code === null ? [] : decodeAppPreset(code).tools;
    };
    await attachment.click();
    await expect(attachment).toBeChecked();
    await expect.poll(selectedTools).toContain("attach-workspace-file");
    await jumpToCategory(page, width, "Tools", "tool");
    await uiVerify.snapshot("ChatJS workspace attachment selected");
    await page.screenshot({
      path: testInfo.outputPath("workspace-attachment.png"),
    });

    await attachment.press("Space");
    await expect(attachment).not.toBeChecked();
    await expect.poll(selectedTools).not.toContain("attach-workspace-file");
    await attachment.press("Space");
    await expect(attachment).toBeChecked();
    if (width === 1440) {
      await page
        .getByRole("button", { name: "Toggle theme", exact: true })
        .click();
      await expect(page.locator("html")).toHaveClass(/dark/u);
      await uiVerify.snapshot(
        "compact capabilities selected and unselected dark"
      );
      await page.screenshot({ path: testInfo.outputPath("dark.png") });
      await page
        .getByRole("button", { name: "Toggle theme", exact: true })
        .click();
    }

    await jumpToCategory(page, width, "Skills", "skill");
    await page.getByLabel("Search skills.sh", { exact: true }).fill("react");
    await page
      .getByRole("button", { name: "Search skills", exact: true })
      .click();
    await page
      .getByTestId(
        "eve-@skills/vercel-labs/agent-skills/vercel-react-best-practices"
      )
      .getByRole("checkbox")
      .check();
    await jumpToCategory(page, width, "Skills", "skill");
    await uiVerify.snapshot("registry skills search selection");
    await page.screenshot({ path: testInfo.outputPath("skills.png") });
    await page.getByRole("button", { name: "Registries", exact: true }).click();
    await page
      .getByText("Add a capability by address", { exact: true })
      .click();
    await page
      .getByLabel("Registry item", { exact: true })
      .fill("@acme/analytics");
    await page
      .getByLabel("Registry URL template")
      .fill("https://registry.example/r/{name}.json");
    await uiVerify.snapshot("named registry configuration");
    await page
      .getByRole("button", { name: "Add capability", exact: true })
      .click();
    await expect(
      page.getByText("Added @acme/analytics to your agent.")
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await page
      .getByTestId("eve-@acme/analytics")
      .getByRole("button", { name: "About @acme/analytics" })
      .click();
    await expect(
      page.getByRole("dialog").getByLabel("Source: @acme")
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      page
        .getByTestId("eve-@acme/analytics")
        .locator("[data-capability-visual]")
    ).toHaveAttribute("data-capability-visual", "category");
    await uiVerify.snapshot("external registry source");
    const search = page.getByLabel("Research search provider", { exact: true });
    await page
      .getByRole("checkbox", {
        name: "Deep Research (@chatjs/deep-research)",
        exact: true,
      })
      .check();
    await expect(search).toHaveCount(0);
    await page
      .getByRole("button", { name: "About Deep Research", exact: true })
      .click();
    await expect(
      page.getByRole("dialog").getByLabel("Source: ChatJS")
    ).toBeVisible();
    await expect(
      page.getByRole("dialog").getByText("Requires ChatJS", { exact: true })
    ).toHaveCount(0);
    await uiVerify.snapshot("native research capability");
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("checkbox", { name: "Attach workspace file", exact: true })
    ).toBeEnabled();
    await expect(
      page.getByRole("checkbox", { name: "Text Documents", exact: true })
    ).toHaveCount(0);
    await page
      .getByRole("checkbox", {
        name: "Deep Research (@chatjs/deep-research)",
        exact: true,
      })
      .uncheck();
    await page.getByRole("tab", { name: "Setup", exact: true }).click();
    const environment = page.getByRole("region", {
      name: "Sandbox",
      exact: true,
    });
    const sandbox = environment.getByRole("radiogroup", {
      name: "Sandbox",
      exact: true,
    });
    await expect(sandbox.getByRole("radio")).toHaveCount(4);
    await expect(
      sandbox.getByRole("radio", { name: "Automatic", exact: true })
    ).toBeChecked();
    await expect(environment.getByRole("combobox")).toHaveCount(0);
    await environment
      .getByRole("button", { name: "About Automatic", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toContainText(
      "Run Docker during the build, or choose a sandbox provider."
    );
    if (width === 1440) {
      await uiVerify.snapshot("automatic sandbox production details");
      await page.screenshot({
        path: testInfo.outputPath("automatic-sandbox.png"),
      });
    }
    await page.keyboard.press("Escape");
    await sandbox
      .getByRole("radio", { name: "just-bash", exact: true })
      .check();
    await expect(
      sandbox.getByRole("radio", { name: "Automatic", exact: true })
    ).not.toBeChecked();
    await expect(environment).toContainText("Cannot run native Python or Node");
    await environment.scrollIntoViewIfNeeded();
    const dockerLogo = environment.locator(
      'img[src="/capability-icons/docker.svg"]'
    );
    await expect(dockerLogo).toBeVisible();
    await expect(dockerLogo).toHaveJSProperty("complete", true);
    expect(
      await dockerLogo.evaluate((img: HTMLImageElement) => img.naturalWidth)
    ).toBeGreaterThan(0);
    await uiVerify.snapshot("native EVE sandboxes");
    await page.screenshot({ path: testInfo.outputPath("sandbox.png") });
    await sandbox.getByRole("radio", { name: "Docker", exact: true }).check();
    await page.getByRole("button", { name: "Get Code", exact: true }).click();
    const recipe = commandAppPreset(
      await page.getByTestId("create-command").textContent()
    );
    expect(recipe.plugins).toEqual([]);
    expect(recipe.sandbox).toBe("docker");
    expect(recipe.eve).toContain(
      "@skills/vercel-labs/agent-skills/vercel-react-best-practices"
    );
    expect(recipe.tools).toContain("attach-workspace-file");
    expect(recipe.eveRegistries).toEqual({
      "@acme": "https://registry.example/r/{name}.json",
    });
    expect(recipe.eve).toContain("instrumentation/braintrust");
    expect(recipe.channels).toEqual(["slack"]);
    expect(recipe.eve).not.toContain("channel/slack");
    expect(recipe.eve).toContain("connection/notion");
    expect(recipe.eve).toContain("connection/linear");
    expect(recipe.eve).toContain("connection/tavily");
    expect(recipe.eve).toContain("connection/firecrawl");
    expect(recipe.eve).toContain("memory/file");
    expect(recipe.tools).not.toContain("tavily-search");
    expect(recipe.tools).not.toContain("firecrawl-search");
    expect(recipe.app).toEqual(initial.app);
    expect(recipe.agent).toMatchObject({
      compaction: { model: "openai/gpt-5-nano" },
      model: "openai/gpt-5-mini",
      reasoning: "high",
    });
    await page.reload();
    await page.getByRole("tab", { name: "Agent", exact: true }).click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true);
    await expect(
      page.getByRole("checkbox", {
        name: "Linear (connection/linear)",
        exact: true,
      })
    ).toBeChecked();
    expect(errors).toEqual([]);
  });
}

test("Native defaults can be unchecked without reinstalling the remaining tools", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.route("**/api/eve-catalog", async (route) => {
    await route.fulfill({ json: parseEveCatalog(catalogFixture) });
  });
  await page.goto("/create");
  await page.getByRole("tab", { name: "Agent", exact: true }).click();
  await Promise.all(
    eveDefaultToolIds.map(async (id) => {
      const card = page.getByTestId(`eve-${id}`);
      await expect(card.getByRole("checkbox")).toBeChecked();
      await expect(card.getByRole("checkbox")).toBeEnabled();
      await expect(card.getByText("Included", { exact: true })).toHaveCount(0);
    })
  );
  const bash = page.getByTestId("eve-tool/bash").getByRole("checkbox");
  const fetch = page.getByTestId("eve-tool/web_fetch").getByRole("checkbox");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/dark/u);
  await page.evaluate(async () => await document.fonts.ready);
  await uiVerify.snapshot(
    "Selected tools with single and multiline descriptions in dark mode"
  );
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("html")).toHaveClass(/light/u);
  const search = page.getByRole("searchbox", { name: "Search tools" });
  await search.fill("unmatched-search-query");
  await expect(page.getByText("No matches. Try another search.")).toBeVisible();
  await uiVerify.snapshot("No tools match the category search");
  await search.clear();
  await bash.uncheck();
  await page.getByRole("button", { name: "Registries", exact: true }).click();
  await page.getByText("Add a capability by address", { exact: true }).click();
  await page.getByLabel("Registry item", { exact: true }).fill("tool/bash");
  await page
    .getByRole("button", { name: "Add capability", exact: true })
    .click();
  await expect(
    page.getByText("Check for conflicting selections in Agent.")
  ).toBeVisible();
  await expect(page.getByText("Added tool/bash to your agent.")).toHaveCount(0);
  await uiVerify.snapshot("Adding a disabled default tool by address");
  await page.keyboard.press("Escape");
  await expect(bash).not.toBeChecked();
  await fetch.uncheck();
  await fetch.check();
  await expect(bash).not.toBeChecked();
  await expect(fetch).toBeChecked();
  await bash.scrollIntoViewIfNeeded();
  await uiVerify.snapshot("native defaults with Bash unchecked");
  await page.screenshot({ path: testInfo.outputPath("native-defaults.png") });
  await page.getByRole("button", { name: "Channels", exact: true }).click();
  const slack = page.getByRole("checkbox", {
    name: "Slack",
    exact: true,
  });
  await slack.check();
  await page.getByRole("button", { name: "Back to Agent" }).click();
  await expect(
    page.getByRole("button", { name: "Selected · 6", exact: true })
  ).toBeVisible();
  await page.getByRole("button", { name: "Selected · 6", exact: true }).click();
  await expect(
    page.getByTestId("capability-list").getByRole("checkbox")
  ).toHaveCount(6);
  await expect(bash).toHaveCount(0);
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  const recipe = commandAppPreset(
    await page.getByTestId("create-command").textContent()
  );
  expect(recipe.channels).toEqual(["slack"]);
  expect(recipe.eve).toEqual([]);
  expect(recipe.agent?.defaultTools).toBe(true);
  expect(recipe.agent?.disabledDefaultTools).toEqual(["tool/bash"]);
  await page.goto(`/create?app=${encodeAppPreset(recipe)}`);
  await page.getByRole("tab", { name: "Agent", exact: true }).click();
  await expect(bash).not.toBeChecked();
  await expect(fetch).toBeChecked();
});

test("Native catalog loading, retry, empty and selected states preserve choices", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 390, height: 1000 });
  let fail = true;
  const loading = Promise.withResolvers<null>();
  await page.route("**/api/eve-catalog", async (route) => {
    await loading.promise;
    await route.fulfill(
      fail
        ? { status: 503, json: { error: "unavailable" } }
        : { json: parseEveCatalog(catalogFixture) }
    );
  });
  await page.goto(
    `/create?app=${encodeAppPreset(installationSelectionSchema.parse({ agent: { defaultTools: false } }))}`
  );
  await page.getByRole("tab", { name: "Agent", exact: true }).click();
  const catalog = page.getByRole("region", {
    name: "EVE catalog",
    exact: true,
  });
  await catalog.scrollIntoViewIfNeeded();
  await expect(catalog.getByText("Loading EVE catalog…")).toBeVisible();
  await uiVerify.snapshot("catalog loading");
  loading.resolve(null);
  await expect(catalog.getByRole("alert")).toBeVisible();
  await uiVerify.snapshot("catalog unavailable retry");
  fail = false;
  await page.getByRole("button", { name: "Retry catalog" }).click();
  await page.getByRole("button", { name: "Selected · 0", exact: true }).click();
  await expect(
    catalog.getByText("No capabilities selected yet.")
  ).toBeVisible();
  await uiVerify.snapshot("catalog no selected capabilities");
  await page.getByRole("button", { name: "Selected · 0", exact: true }).click();
  await page
    .getByRole("checkbox", { name: "Web Fetch (tool/web_fetch)" })
    .check();
  await page.getByRole("button", { name: "Selected · 1", exact: true }).click();
  await expect(
    catalog.getByTestId("capability-list").getByRole("checkbox")
  ).toHaveCount(1);
  await expect(
    catalog.getByTestId("capability-list").getByRole("checkbox")
  ).toBeChecked();
  await expect(
    catalog
      .getByTestId("eve-tool/web_fetch")
      .locator("[data-capability-visual]")
  ).toHaveAttribute("data-capability-visual", "symbol");
  await uiVerify.snapshot("catalog functional tool icons");
  await page.screenshot({ path: testInfo.outputPath("selected.png") });
});

// These existing services previously rendered category fallbacks. Use the actual
// bundled assets so a missing file or invalid SVG fails in the browser too.
test("Existing service logos render across every agent category", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1440, height: 1800 });
  const services = [
    ["connection/candid", "Candid"],
    ["connection/local-falcon", "Local Falcon"],
    ["connection/natural", "Natural"],
    ["channel/recall", "Recall.ai"],
    ["channel/chat-sdk-velt", "Velt"],
    ["channel/chat-sdk-sendblue", "Sendblue"],
    ["channel/linq", "Linq"],
    ["channel/chat-sdk-kapso", "Kapso"],
    ["channel/photon-imessage", "Photon iMessage"],
    ["channel/chat-sdk-lark", "Lark / Feishu"],
    ["channel/chat-sdk-beeper", "Beeper"],
    ["extension/agent-browser", "agent-browser"],
    ["extension/jetty", "Jetty"],
    ["memory/arcana", "Kybernesis Arcana"],
    ["memory/memco", "memco"],
    ["instrumentation/raindrop", "Raindrop"],
    ["instrumentation/oodle", "Oodle"],
  ] as const;
  await page.route("**/api/eve-catalog", async (route) => {
    await route.fulfill({
      json: parseEveCatalog({
        items: services.map(([name, title]) => ({ name, title })),
      }),
    });
  });
  await page.goto("/create");
  await page.getByRole("tab", { name: "Agent", exact: true }).click();
  await expect(page.getByTestId("eve-connection/candid")).toBeAttached();
  // Load offscreen images too, so this verifies the entire local asset set.
  const verifyLogos = async (items: readonly (typeof services)[number][]) => {
    await page.locator("img").evaluateAll((images) => {
      for (const image of images) {
        if (image instanceof HTMLImageElement) {
          image.loading = "eager";
        }
      }
    });
    await Promise.all(
      items.map(async ([id]) => {
        const card = page.getByTestId(`eve-${id}`);
        await expect(
          card.locator('[data-capability-visual="brand"]')
        ).toBeVisible();
        await expect
          .poll(
            async () =>
              await card
                .locator("img")
                .evaluate(
                  (image: HTMLImageElement) =>
                    image.complete && image.naturalWidth > 0
                )
          )
          .toBe(true);
      })
    );
  };
  await verifyLogos(services.filter(([id]) => !id.startsWith("channel/")));
  await page.getByRole("button", { name: "Channels", exact: true }).click();
  await verifyLogos(services.filter(([id]) => id.startsWith("channel/")));
  const themeToggle = page.getByRole("button", {
    name: "Toggle theme",
    exact: true,
  });
  await uiVerify.snapshot("Monochrome channels in light mode");
  await themeToggle.click();
  await uiVerify.snapshot("Monochrome channels in dark mode");
  await themeToggle.click();
  await page.getByRole("button", { name: "Back to Agent" }).click();
  const capture = async (theme: string) => {
    await jumpToCategory(page, 1440, "Connections", "connection");
    await uiVerify.snapshot(`complete service logos ${theme}`);
    await page.screenshot({
      path: testInfo.outputPath(`service-logos-${theme}.png`),
    });
  };
  await capture("light");
  await page.getByRole("button", { name: "Toggle theme", exact: true }).click();
  await capture("dark");
});

for (const width of [1440, 845, 390]) {
  test(`Research bundle belongs to Extensions at ${width}px`, async ({
    page,
    uiVerify,
  }, testInfo) => {
    uiVerify.disableAutoSnapshot();
    await page.setViewportSize({ width, height: 1000 });
    await page.route("**/api/eve-catalog", async (route) => {
      await route.fulfill({ json: parseEveCatalog(catalogFixture) });
    });
    const initial = installationSelectionSchema.parse({
      gateway: "vercel",
      storage: { source: "vercel-blob" },
    });
    await page.goto(`/create?app=${encodeAppPreset(initial)}`);
    await page.getByRole("tab", { name: "Agent", exact: true }).click();
    const extensions = page.getByRole("region", {
      name: "Extensions",
      exact: true,
    });
    const research = extensions.getByRole("checkbox", {
      name: "Deep Research (@chatjs/deep-research)",
      exact: true,
    });
    await expect(
      page.getByRole("region", {
        name: "Application capabilities",
        exact: true,
      })
    ).toHaveCount(0);
    await research.check();
    await expect(
      extensions.getByLabel("Research search provider", { exact: true })
    ).toHaveCount(0);
    await expect(
      page.getByRole("checkbox", {
        name: "Deep Research (@chatjs/deep-research)",
        exact: true,
      })
    ).toHaveCount(1);
    await expect(
      page.getByRole("checkbox", { name: "Text Documents", exact: true })
    ).toHaveCount(0);
    await expect(
      page.getByRole("checkbox", { name: "Attach workspace file", exact: true })
    ).not.toBeChecked();
    await jumpToCategory(page, width, "Extensions", "extension");
    await uiVerify.snapshot("research extension with native registry items");
    await page.screenshot({
      path: testInfo.outputPath("research-extension.png"),
    });
    await extensions
      .getByRole("button", { name: "About Deep Research", exact: true })
      .click();
    const details = page.getByRole("dialog");
    await expect(details.getByLabel("Source: ChatJS")).toBeVisible();
    await expect(
      details.getByText("Requires ChatJS", { exact: true })
    ).toHaveCount(0);
    await page.keyboard.press("Escape");
    await research.uncheck();
    await expect(research).not.toBeChecked();
    await expect(
      page.getByRole("checkbox", { name: "Attach workspace file", exact: true })
    ).not.toBeChecked();
  });
}

test("an imported native research selection remains one Extension choice", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.route("**/api/eve-catalog", async (route) => {
    await route.fulfill({ json: parseEveCatalog(catalogFixture) });
  });
  const installation = installationSelectionSchema.parse({
    gateway: "vercel",
    eve: ["@chatjs/deep-research"],
  });
  await page.goto(`/create?app=${encodeAppPreset(installation)}`);
  await page.getByRole("tab", { name: "Agent", exact: true }).click();
  const research = page
    .getByRole("region", { name: "Extensions", exact: true })
    .getByRole("checkbox", {
      name: "Deep Research (@chatjs/deep-research)",
      exact: true,
    });
  await expect(research).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: /Deep Research/u })
  ).toHaveCount(1);
  await page.getByRole("tab", { name: "Setup", exact: true }).click();
  await page.getByRole("button", { name: "Requirements" }).click();
  const checklist = page.getByRole("group", { name: "Integration setup" });
  await expect(
    checklist.getByRole("link", { name: "Deep Research" })
  ).toBeAttached();
  await expect(checklist).toContainText("chatjs/eve-setup.md");
  await page.keyboard.press("Escape");
  await page.getByRole("tab", { name: "Agent", exact: true }).click();
  await research.click();
  await expect(
    page.getByRole("checkbox", {
      name: "Deep Research (@chatjs/deep-research)",
      exact: true,
    })
  ).not.toBeChecked();
});

test("standalone setup keeps the generated instructions for an unlisted EVE address", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.route("**/api/eve-catalog", async (route) => {
    await route.fulfill({ json: [] });
  });
  const app = encodeAppPreset({
    app: { kind: "none" },
    plugins: [],
    tools: [],
    eve: ["https://example.com/r/custom.json"],
  });
  await page.goto(`/create?ui=none&tab=setup&app=${app}`);
  await page.getByRole("button", { name: "Requirements" }).click();
  const checklist = page.getByRole("group", { name: "Integration setup" });
  await expect(checklist).toContainText("chatjs/eve-setup.md");
  await expect(checklist).not.toContainText("Checking selected integrations");
  await expect(checklist).toBeVisible();
  await uiVerify.snapshot("Setup for an unlisted EVE address");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Get Code", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("chatjs/eve-setup.md");
});

for (const width of [1440, 390]) {
  test(`External registries browse, share, export and remove at ${width}px`, async ({
    page,
    uiVerify,
  }, testInfo) => {
    uiVerify.disableAutoSnapshot();
    await page.setViewportSize({ width, height: 1000 });
    await page.route("**/api/eve-catalog", async (route) => {
      await route.fulfill({ json: parseEveCatalog(catalogFixture) });
    });
    const chatjsIndex = "https://quiver.example/r/registry.json";
    const nativeIndex = "https://eve.example/catalog/registry.json";
    const nativeTemplate = "https://eve.example/items/{name}.json";
    const svgAddress = "https://quiver.example/r/generate-svg.json";
    const paletteAddress = "https://quiver.example/r/palette.json";
    let unavailable = false;
    await page.route("**/api/external-registry?*", async (route) => {
      const query = new URL(route.request().url()).searchParams;
      const url = query.get("url");
      if (url === chatjsIndex && unavailable) {
        await route.fulfill({
          status: 502,
          json: { error: "Could not load Quiver." },
        });
        return;
      }
      if (url === chatjsIndex) {
        await route.fulfill({
          json: {
            title: "Quiver",
            eve: [],
            chatjs: [
              {
                name: "generate-svg",
                address: svgAddress,
                source: "Quiver",
                title: "Generate SVGs",
                description: "Generate editable SVG variations.",
                dependencies: ["image-viewer", paletteAddress],
                definition: {
                  id: "generate-svg",
                  kind: "tool",
                  envRequirements: [{ options: [["QUIVERAI_API_KEY"]] }],
                  requiresTools: [],
                  tools: [{ toolExport: "generateSvg" }],
                },
              },
              {
                name: "palette",
                address: paletteAddress,
                source: "Quiver",
                title: "Palette",
                description: "Support SVG colors.",
                dependencies: [],
                definition: {
                  id: "palette",
                  kind: "plugin",
                  contractVersion: 4,
                  files: [],
                },
              },
            ],
            listed: [svgAddress],
            skipped: 0,
          },
        });
        return;
      }
      if (url === nativeIndex) {
        expect(query.get("namespace")).toBe("@studio");
        expect(query.get("itemTemplate")).toBe(nativeTemplate);
        await route.fulfill({
          json: {
            title: "Studio",
            eve: [
              {
                id: "@studio/analysis/insights",
                title: "Insights",
                description: "Summarize project activity.",
                category: "analysis",
                source: "Studio",
                setup: false,
                environment: [],
                docs: "https://eve.example/help",
              },
              {
                id: "@studio/tool/catalog-audit",
                title: "Catalog audit",
                description: "Review registry metadata.",
                category: "registries",
                source: "Studio",
                setup: false,
                environment: [],
                docs: "https://eve.example/help",
              },
            ],
            chatjs: [],
            listed: [],
            skipped: 0,
          },
        });
        return;
      }
      await route.fulfill({
        status: 422,
        json: {
          error:
            url?.endsWith("/empty.json") === true
              ? "This registry index is empty."
              : "No supported capabilities found.",
        },
      });
    });
    await page.goto("/create");
    const agentTab = page.getByRole("tab", { name: "Agent", exact: true });
    await agentTab.click();
    const registries = page.getByRole("button", {
      name: "Registries",
      exact: true,
    });
    await registries.click();
    const sources = page.getByRole("region", { name: "External registries" });
    const addButton = sources.getByRole("button", { name: "Add registry" });
    const dialog = page.getByRole("dialog", { name: "Add registry" });
    const input = dialog.getByRole("textbox", { name: "Registry index URL" });
    const submit = dialog.getByRole("button", {
      name: "Add registry",
      exact: true,
    });
    await addButton.press("Enter");
    await input.fill("not a url");
    await input.press("Enter");
    await expect(dialog.getByRole("alert")).toContainText("public HTTPS");
    await input.fill("https://quiver.example/r/empty.json");
    await submit.click();
    await expect(dialog.getByRole("alert")).toContainText("is empty");
    await input.fill("https://quiver.example/r/item.json");
    await submit.click();
    await expect(dialog.getByRole("alert")).toContainText(
      "No supported capabilities"
    );
    await input.fill(chatjsIndex);
    await input.press("Enter");
    await expect(dialog).toBeHidden();
    await expect(sources.getByText("Quiver", { exact: true })).toBeVisible();
    await expect(
      sources.getByRole("link", { name: "Registry index · quiver.example" })
    ).toHaveAttribute("href", chatjsIndex);
    await addButton.click();
    await input.fill(chatjsIndex);
    await submit.click();
    await expect(dialog.getByRole("alert")).toContainText("only once");
    await input.fill(nativeIndex);
    await dialog
      .getByRole("button", { name: "Installation addresses" })
      .click();
    await dialog.getByLabel("EVE namespace (optional)").fill("@studio");
    await dialog
      .getByLabel("Item URL template (optional)")
      .fill(nativeTemplate);
    await uiVerify.snapshot(
      "external registry index and native address mapping"
    );
    await page.screenshot({ path: testInfo.outputPath("add-registry.png") });
    await submit.click();

    await expect(dialog).toBeHidden();
    const quiverSource = sources.getByText("Quiver", { exact: true });
    const studioSource = sources.getByText("Studio · @studio", { exact: true });
    const quiverColor = await quiverSource.evaluate(
      (el) => getComputedStyle(el).color
    );
    await expect(studioSource).not.toHaveCSS("color", quiverColor);
    await expect(page.locator("#agent-registries")).toHaveCount(1);
    await page.keyboard.press("Escape");
    const tools = page.getByRole("region", { name: "Tools", exact: true });
    const svgCard = tools.getByRole("article").filter({
      has: page.getByText("Generate SVGs", { exact: true }),
    });
    const svg = svgCard.getByRole("checkbox", {
      name: "Generate SVGs (Quiver)",
      exact: true,
    });
    const insight = page.getByRole("checkbox", {
      name: "Insights (@studio/analysis/insights)",
      exact: true,
    });
    const externalBadge = svgCard.getByTitle("External registry: Quiver");
    await expect(externalBadge).toHaveText("Quiver");
    await expect(externalBadge.locator("svg")).toBeVisible();
    await expect(externalBadge).toHaveCSS("color", quiverColor);
    const [titleBox, badgeBox] = await Promise.all([
      svgCard.getByText("Generate SVGs", { exact: true }).boundingBox(),
      externalBadge.boundingBox(),
    ]);
    if (titleBox === null || badgeBox === null) {
      throw new Error("The tool title and its source badge must be visible.");
    }
    expect(badgeBox.y + badgeBox.height / 2).toBeCloseTo(
      titleBox.y + titleBox.height / 2
    );
    await svg.press("Space");
    await expect(svg).toBeChecked();
    await insight.check();
    await expect(insight).toBeChecked();
    const registriesCategory = page.locator('[id="agent-category:registries"]');
    await expect(
      registriesCategory.getByRole("checkbox", { name: /Catalog audit/u })
    ).toBeVisible();
    const requiredPalette = page.getByRole("checkbox", {
      name: "Palette (Quiver)",
      exact: true,
    });
    await expect(requiredPalette).toBeChecked();
    await expect(requiredPalette).toBeDisabled();
    await expect(
      page.getByRole("region", { name: "analysis" }).getByText("Studio")
    ).toBeVisible();
    await registries.click();
    await expect(sources.getByText("1 selected", { exact: true })).toHaveCount(
      2
    );
    await uiVerify.snapshot("matching registry cards and source badges");
    await page.screenshot({
      path: testInfo.outputPath("registry-sources.png"),
    });
    await page.keyboard.press("Escape");
    if (width === 1440) {
      const themeToggle = page.getByRole("button", {
        name: "Toggle theme",
        exact: true,
      });
      await themeToggle.click();
      await expect(page.locator("html")).toHaveClass(/dark/u);
      await registries.click();
      const darkQuiverColor = await quiverSource.evaluate(
        (element) => getComputedStyle(element).color
      );
      await page.keyboard.press("Escape");
      await expect(externalBadge).toHaveCSS("color", darkQuiverColor);
      expect(darkQuiverColor).not.toBe(quiverColor);
      await expect(
        page
          .getByRole("region", { name: "Tools", exact: true })
          .getByText("ChatJS", { exact: true })
          .first()
      ).toBeVisible();
      await uiVerify.snapshot(
        "external and built-in source badges in dark mode"
      );
      await page.screenshot({
        path: testInfo.outputPath("registry-sources-dark.png"),
      });
      await themeToggle.click();
    }
    const url = new URL(page.url());
    expect(url.pathname).toBe("/create");
    expect(url.searchParams.get("tab")).toBe("agent");
    await page.reload();
    await expect(agentTab).toHaveAttribute("aria-selected", "true");
    await expect(svg).toBeChecked();
    await expect(insight).toBeChecked();

    await page.getByRole("button", { name: "Get Code", exact: true }).click();
    const recipe = commandAppPreset(
      await page.getByTestId("create-command").textContent()
    );
    expect(recipe.tools).toContain(svgAddress);
    expect(recipe.plugins).toContain("image-viewer");
    expect(recipe.plugins).toContain(paletteAddress);
    expect(recipe.eve).toContain("@studio/analysis/insights");
    expect(recipe.eveRegistries).toEqual({ "@studio": nativeTemplate });
    expect(recipe.registrySources).toHaveLength(2);
    const sharedSelection = page.url();
    await page.goto(`/create?tab=agent&app=${encodeAppPreset(recipe)}`);
    await expect(requiredPalette).toBeChecked();
    await expect(
      page.getByRole("region", { name: "Unavailable selections" })
    ).toHaveCount(0);
    await page.goto(sharedSelection);

    unavailable = true;
    await page.reload();
    await expect(agentTab).toHaveAttribute("aria-selected", "true");
    await registries.click();
    await expect(
      sources.getByText(/Could not load Quiver.*selections are saved/u)
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(insight).toBeChecked();
    const missing = page
      .getByRole("region", { name: "Unavailable selections" })
      .getByRole("checkbox", {
        name: `Unavailable registry item: ${svgAddress}`,
        exact: true,
      });
    await expect(missing).toBeChecked();
    await uiVerify.snapshot(
      "unavailable external registry preserves selections"
    );
    await missing.click();
    await expect(missing).toHaveCount(0);
    await expect(insight).toBeChecked();
    await page.getByRole("button", { name: "Get Code", exact: true }).click();
    const recovered = commandAppPreset(
      await page.getByTestId("create-command").textContent()
    );
    expect(recovered.tools).not.toContain(svgAddress);
    expect(recovered.eve).toContain("@studio/analysis/insights");
    expect(recovered.registrySources).toHaveLength(2);
    await page.keyboard.press("Escape");
    unavailable = false;
    await registries.click();
    await sources
      .getByRole("button", { name: "Retry registry", exact: true })
      .click();
    await page.keyboard.press("Escape");
    await svg.check();
    await expect(svg).toBeChecked();
    await registries.click();
    await sources
      .getByRole("button", { name: "Remove Quiver", exact: true })
      .click();
    const removal = page.getByRole("alertdialog");
    await expect(removal).toContainText("1 selected item");
    await uiVerify.snapshot("remove registry with selected tool");
    await removal
      .getByRole("button", { name: "Remove registry", exact: true })
      .click();
    await page.keyboard.press("Escape");
    await expect(svg).toHaveCount(0);
    await expect(insight).toBeChecked();
  });
}

test("Portable presets replace only their own items and remain editable", async ({
  page,
  uiVerify,
}, testInfo) => {
  uiVerify.disableAutoSnapshot();
  await page.route("**/api/eve-catalog", async (route) => {
    await route.fulfill({ json: [] });
  });
  await page.goto("/create?tab=agent");
  const trigger = page
    .getByRole("navigation", { name: "Agent categories" })
    .getByRole("button", { name: "Agent presets" });
  const presets = page.getByRole("menu", { name: "Agent presets" });
  const choose = async (name: string) => {
    await trigger.click();
    await presets.getByRole("menuitem", { name, exact: true }).click();
    await expect(presets).toBeHidden();
  };
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const toggle = (id: string) =>
    page.getByTestId(`eve-${id}`).getByRole("checkbox");
  await expect(trigger).toHaveText("Preset");
  await expect(page.locator(".create-root")).toHaveAttribute(
    "aria-busy",
    "false"
  );
  await trigger.press("Enter");
  await expect(presets).toBeVisible();
  await page.keyboard.press("c");
  await expect(presets).toContainText("Tools 7 → 8");
  await expect(presets).toContainText("Skills 0 → 1");
  await expect(toggle("skill/code-review")).not.toBeChecked();
  expect(new URL(page.url()).searchParams.get("app")).toBeNull();
  await uiVerify.snapshot("Agent sidebar preset preview on keyboard focus");
  await page.keyboard.press("Enter");
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveText("Preset");
  await expect(undo).toHaveAttribute("title", "Undo Coding");
  await expect(toggle("skill/code-review")).toBeChecked();
  await uiVerify.snapshot("Applied agent preset with sidebar undo");
  await choose("Coding");
  await undo.click();
  await expect(trigger).toBeFocused();
  await expect(toggle("skill/code-review")).not.toBeChecked();
  await expect
    .poll(() => new URL(page.url()).searchParams.get("app"))
    .toBeNull();
  await choose("Coding");
  await expect(toggle("skill/code-review")).toBeChecked();
  await expect(toggle("instructions/coding")).toBeChecked();
  await expect(toggle("integration/board-repository")).toHaveCount(0);
  await uiVerify.snapshot("Editable agent presets in Chat");
  await page.screenshot({ path: testInfo.outputPath("presets.png") });
  await toggle("tool/bash").uncheck();
  await expect(toggle("tool/bash")).not.toBeChecked();
  await expect(undo).toHaveCount(0);
  await choose("Research");
  await expect(toggle("@chatjs/deep-research")).toBeChecked();
  await expect(toggle("skill/code-review")).not.toBeChecked();
  await choose("General purpose");
  await expect(toggle("tool/web_fetch")).toBeChecked();
  await expect(toggle("tool/bash")).not.toBeChecked();
  await expect(
    page.getByRole("checkbox", {
      name: "Deep Research (@chatjs/deep-research)",
      exact: true,
    })
  ).not.toBeChecked();
  await page.getByRole("tab", { name: "Setup", exact: true }).click();
  await page.getByRole("button", { name: "Requirements" }).click();
  const setup = page.getByRole("group", { name: "Integration setup" });
  await expect(setup).toContainText("chatjs/eve-setup.md");
  await expect(setup.getByRole("listitem")).toHaveCount(0);
});

test("Custom Agent categories stay distinct from workspace sections and inherited keys", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  const json = parseEveCatalog(catalogFixture);
  await page.route("**/api/eve-catalog", async (route) => {
    await route.fulfill({
      json: [
        ...json,
        ...["constructor", "channels", "model"].map((category) => ({
          ...json[0],
          category,
          id: `@sample/${category}`,
          title: "Example capability",
        })),
      ],
    });
  });
  await page.goto("/create?ui=none&tab=agent");
  await expect(page.locator("#agent-model")).toHaveCount(1);
  await page.getByRole("link", { name: "model", exact: true }).click();
  await expect(page.getByTestId("eve-@sample/model")).toBeInViewport();
  await page.getByRole("link", { name: "channels", exact: true }).click();
  await expect(page.getByTestId("eve-@sample/channels")).toBeInViewport();
  await page.getByRole("link", { name: "constructor", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Search constructor" });
  await search.fill("Example");
  await expect(page.getByTestId("eve-@sample/constructor")).toBeInViewport();
  await uiVerify.snapshot("Custom category search beside built-in navigation");
  await page.getByRole("button", { name: "Channels", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Messaging channels" })
  ).toBeVisible();
});

for (const [ui, width] of [
  ["chat", 1280],
  ["board", 390],
  ["none", 320],
] as const) {
  test(`Integration discovery and setup follow the ${ui} preset`, async ({
    page,
    uiVerify,
  }, testInfo) => {
    uiVerify.disableAutoSnapshot();
    await page.setViewportSize({ width, height: 840 });
    await page.route("**/api/eve-catalog", async (route) => {
      await route.fulfill({
        json: parseEveCatalog({
          items: [
            ...catalogFixture.items,
            {
              name: "channel/linear",
              title: "Linear Agent",
              description: "Delegate issues to an agent.",
            },
            {
              name: "channel/chat-sdk-whatsapp",
              title: "WhatsApp",
              description: "Messaging through WhatsApp Business Cloud.",
            },
            {
              name: "channel/twilio",
              title: "Twilio",
              description: "Send SMS messages.",
            },
          ],
        }),
      });
    });
    await page.goto(`/create?ui=${ui}&tab=channels`);
    await expect(page.locator(".create-root")).toHaveAttribute(
      "aria-busy",
      "false"
    );
    const channel = page.getByTestId("eve-channel/whatsapp");
    await expect(channel).toContainText("WhatsApp Business Cloud");
    await expect(
      channel.locator('[data-capability-visual="brand"] img')
    ).toHaveCSS("opacity", "1");
    const search = page.getByLabel("Find a channel");
    await search.fill("SMS");
    await expect(page.getByTestId("eve-channel/twilio")).toBeVisible();
    await expect(channel).toHaveCount(0);
    await search.clear();
    await channel.getByRole("checkbox").check();
    await channel.getByRole("button", { name: "About WhatsApp" }).click();
    const details = page.getByRole("dialog");
    await expect(details).toContainText("REDIS_URL");
    await expect(details.getByRole("link")).toHaveAttribute(
      "href",
      "https://eve.dev/integrations/chat-sdk-whatsapp"
    );
    if (ui === "board") {
      await uiVerify.snapshot("Channel credentials on mobile");
    }
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Search Agent" }).click();
    const input = page.getByLabel("Search all capabilities");
    await expect(input).toBeFocused();
    await input.fill("linear");
    await expect(
      details.getByTestId("search-eve-channel/linear")
    ).toBeVisible();
    const connection = details.getByTestId("search-eve-connection/linear");
    await expect(connection).toContainText("MCP");
    await connection.getByRole("checkbox").check();
    if (ui === "chat") {
      await uiVerify.snapshot("Linear connection and channel in Agent search");
    }
    await input.fill("no matching providers");
    await expect(details).toContainText("No matches.");
    if (ui === "none") {
      await uiVerify.snapshot("No integration matches on a small screen");
    }
    await input.fill("braintrust");
    await details.getByRole("checkbox", { name: /Braintrust/u }).check();
    await page.keyboard.press("Escape");
    await page.getByRole("tab", { name: "Setup", exact: true }).click();
    await page.getByRole("button", { name: "Requirements" }).click();
    const checklist = page.getByRole("group", { name: "Integration setup" });
    await expect(checklist).toContainText("BRAINTRUST_API_KEY");
    await expect(checklist).toContainText("WHATSAPP_ACCESS_TOKEN");
    await expect(checklist).toContainText("chatjs/eve-setup.md");
    await checklist.scrollIntoViewIfNeeded();
    if (ui === "chat") {
      await uiVerify.snapshot("Integration requirements in Setup");
    }
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Get Code", exact: true }).click();
    if (ui !== "none") {
      await details.getByText("After installation", { exact: true }).click();
    }
    const summary = details.getByRole("group", { name: "Integration setup" });
    await expect(summary).toContainText("BRAINTRUST_API_KEY");
    await expect(summary).toContainText("REDIS_URL");
    await expect(
      summary.getByRole("link", { name: "Linear", exact: true })
    ).toHaveAttribute("href", "https://eve.dev/integrations/linear");
    const code = details.getByTestId(
      ui === "none" ? "agent-command" : "create-command"
    );
    const selection = commandAppPreset(await code.textContent());
    expect(selection.channels).toEqual(["whatsapp"]);
    expect(selection.eve).toContain("connection/linear");
    expect(selection.eve).toContain("instrumentation/braintrust");
    expect(selection.eve).not.toContain("channel/chat-sdk-whatsapp");
    await summary.scrollIntoViewIfNeeded();
    if (ui === "none") {
      await uiVerify.snapshot("Standalone install with provider setup");
    }
    await page.screenshot({
      path: testInfo.outputPath("integration-checklist.png"),
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBe(width);
  });
}

test("Channels keep visible icons while the catalog and logos load or fail", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 390, height: 940 });
  const catalog = Promise.withResolvers<null>();
  const logos = Promise.withResolvers<null>();
  let unavailable = true;
  await page.route("**/api/eve-catalog", async (route) => {
    await catalog.promise;
    await route.fulfill(
      unavailable
        ? { status: 503, json: { error: "unavailable" } }
        : { json: parseEveCatalog(catalogFixture) }
    );
  });
  await page.route("**/capability-icons/*.svg", async (route) => {
    await logos.promise;
    await (route.request().url().endsWith("/microsoft-teams.svg")
      ? route.abort()
      : route.continue());
  });
  await page.goto("/create?tab=channels", { waitUntil: "domcontentloaded" });
  const channels = page.getByRole("region", { name: "Messaging channels" });
  const slack = channels.getByTestId("eve-channel/slack");
  const teams = channels.getByTestId("eve-channel/teams");
  await expect(channels.getByRole("status")).toContainText(
    "Loading more channels"
  );
  await expect(channels.locator("[data-capability-visual] svg")).toHaveCount(3);
  await expect(slack.locator("[data-capability-visual] svg")).toBeVisible();
  await expect(slack.locator("img")).toHaveCSS("opacity", "0");
  await uiVerify.snapshot("Channel symbols while service marks load");
  logos.resolve(null);
  catalog.resolve(null);
  await expect(slack.locator("img")).toHaveCSS("opacity", "1");
  await expect(teams.locator("img")).toHaveCount(0);
  await expect(teams.locator("[data-capability-visual] svg")).toBeVisible();
  await expect(channels.getByRole("alert")).toBeVisible();
  await uiVerify.snapshot("Channels with a missing logo and offline catalog");
  unavailable = false;
  await channels
    .getByRole("button", { name: "Reload channel catalog" })
    .click();
  await expect(channels.getByTestId("eve-channel/discord")).toBeVisible();
  await expect(channels.getByRole("alert")).toHaveCount(0);
  await expect(channels.getByRole("status")).toHaveCount(0);
});

for (const width of [1440, 390]) {
  test(`Chat worker connection exports a choice without credentials at ${width}px`, async ({
    page,
    uiVerify,
  }) => {
    uiVerify.disableAutoSnapshot();
    await page.setViewportSize({ width, height: 960 });
    await page.route("**/api/eve-catalog", async (route) => {
      await route.fulfill({ json: parseEveCatalog(catalogFixture) });
    });
    await page.goto("/create?tab=agent");
    const local = page.getByRole("radio", {
      name: "Create an agent",
      exact: true,
    });
    const existing = page.getByRole("radio", {
      name: "Connect an existing agent",
      exact: true,
    });
    await expect(local).toBeChecked({ timeout: 15_000 });
    await expect(existing).toBeInViewport();
    await uiVerify.snapshot("Chat with a new worker");
    await existing.click();
    await expect(
      page.getByText(/Use a trusted worker with Chat/u)
    ).toBeVisible();
    await expect(
      page.getByText("CHAT_APP_ORIGIN", { exact: true })
    ).toBeVisible();
    await uiVerify.snapshot("Chat with an existing worker");
    await page.getByRole("button", { name: "Get Code", exact: true }).click();
    const command = await page.getByTestId("create-command").textContent();
    expect(command).not.toContain("EVE_GATEWAY_SECRET");
    const recipe = commandAppPreset(command);
    expect(recipe.app).toEqual({ kind: "chat", connectAgent: true });
    await page.getByText("After installation", { exact: true }).click();
    const checklist = page.getByLabel("Environment and access");
    await expect(checklist.getByText("Connected Chat worker")).toBeVisible();
    await expect(
      checklist.getByText("EVE_INTERNAL_ORIGIN", { exact: true })
    ).toBeVisible();
    await checklist.getByText("Connected Chat worker").scrollIntoViewIfNeeded();
    await expect(checklist.getByText(/Set CHAT_APP_ORIGIN/u)).toBeVisible();
    await uiVerify.snapshot("Connected Chat setup");
    await page.screenshot({
      path: test.info().outputPath("connected-chat.png"),
    });
    await page.goto(`/create?tab=agent&app=${encodeAppPreset(recipe)}`);
    await expect(existing).toBeChecked();
    await local.click();
    await expect(page.getByText(/Use a trusted worker with Chat/u)).toHaveCount(
      0
    );
  });
}

for (const width of [1440, 390]) {
  test(`Board worker connection exports a choice without credentials at ${width}px`, async ({
    page,
    uiVerify,
  }) => {
    uiVerify.disableAutoSnapshot();
    await page.setViewportSize({ width, height: 960 });
    await page.route("**/api/eve-catalog", async (route) => {
      await route.fulfill({ json: parseEveCatalog(catalogFixture) });
    });
    await page.goto("/create?tab=agent&ui=board");
    const existing = page.getByRole("radio", {
      name: "Connect an existing agent",
      exact: true,
    });
    await expect(existing).toBeVisible({ timeout: 12_000 });
    const model = page.locator("#agent-model-id");
    await expect(async () => {
      await model.fill("invalid draft");
      await expect(model).toHaveAttribute("aria-invalid", "true", {
        timeout: 500,
      });
    }).toPass({ timeout: 10_000 });
    await existing.click();
    await expect(
      page.getByText(/standalone EVE or Chat worker/u)
    ).toBeVisible();
    await expect(page.getByText(/Tools are off by default/u)).toBeVisible();
    await expect(page.getByLabel("Model ID", { exact: true })).toHaveCount(0);
    await expect(page.locator("#agent-reasoning")).toHaveCount(0);
    await expect(page.locator("#agent-tool")).toHaveCount(0);
    await expect(page.getByTestId("eve-integration/board-slack")).toBeVisible();
    await expect(
      page.getByTestId("eve-integration/board-repository")
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Edit channels" })
    ).toHaveCount(0);
    await uiVerify.snapshot("Board with an existing worker");
    await page.screenshot({
      path: test.info().outputPath("board-connection.png"),
    });
    await page
      .getByRole("radio", { name: "Create an agent", exact: true })
      .click();
    await expect(page.locator("#agent-tool")).toHaveCount(1);
    await existing.click();
    await page.getByRole("button", { name: "Get Code", exact: true }).click();
    const command = await page.getByTestId("create-command").textContent();
    expect(command).not.toContain("BOARD_WORKER_SECRET");
    const recipe = commandAppPreset(command);
    expect(recipe.app).toMatchObject({ kind: "board", connectAgent: true });
    await page.goto(`/create?tab=agent&app=${encodeAppPreset(recipe)}`);
    await expect(existing).toBeChecked();
    await expect(page.locator("#agent-gateway")).toHaveCount(0);
    await page.goto(
      `/create?tab=agent&app=${encodeAppPreset({ ...recipe, plugins: ["ai-titles"] })}`
    );
    await expect(page.getByText("Board plugin gateway")).toBeVisible();
    await expect(page.locator("#agent-gateway")).toBeVisible();
    await expect(model).toHaveCount(0);
    await uiVerify.snapshot("Connected Board with a local plugin gateway");
    await page.goto(
      `/create?tab=agent&app=${encodeAppPreset({ ...recipe, agent: { model: "demo/worker", reasoning: "high", defaultTools: false, approval: "never" }, channels: ["slack"], eve: ["integration/board-github"] })}`
    );
    const remove = page.getByRole("button", { name: "Remove worker choices" });
    await expect(remove).toBeVisible();
    await uiVerify.snapshot("Connected Board with pending worker choices");
    await remove.click();
    await expect(remove).toHaveCount(0);
    await page.getByRole("button", { name: "Get Code", exact: true }).click();
    const cleaned = commandAppPreset(
      await page.getByTestId("create-command").textContent()
    );
    expect(cleaned.agent).toBeUndefined();
    expect(cleaned.channels ?? []).toEqual([]);
    expect(cleaned.eve).toEqual(["integration/board-github"]);
  });
}
