import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { expect, test } from "@playwright/test";
import type { TestInfo } from "@playwright/test";

test("installed renderer states stay readable at desktop and mobile sizes", async ({
  page,
}) => {
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  await page.goto("/");
  const styles = await page
    .locator('link[rel="stylesheet"]')
    .evaluateAll((links: readonly { readonly outerHTML: string }[]) =>
      links
        .map((link: { readonly outerHTML: string }) => link.outerHTML)
        .join("")
    );
  expect(styles.length).toBeGreaterThan(0);
  const content = execFileSync("bun", ["tests/eve-renderer-fixture.ts"], {
    encoding: "utf-8",
  });
  await page.setContent(
    `<!doctype html><html class="dark"><head>${styles}</head><body class="bg-background text-foreground">${content}</body></html>`
  );
  await expect(
    page.getByText("sample-notes.md", { exact: true })
  ).toBeVisible();
  const approved = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Approval received", exact: true }),
  });
  await expect(approved.getByText("Preparing download…")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(2);
  await expect(page.getByText("Request declined.")).toBeVisible();
  /* oxlint-disable eslint/no-await-in-loop -- Viewport changes and screenshots operate on the same browser page. */
  for (const width of [1100, 390]) {
    await page.setViewportSize({ height: 850, width });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      animations: "disabled",
      fullPage: true,
      path: `tests/eve-results/screenshots/eve-renderer-states-${width}.png`,
    });
  }
  /* oxlint-enable eslint/no-await-in-loop */
});

test("native video renderer covers progress, completion and failure states", async ({
  page,
}) => {
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.route(
    "**/api/files/abcdefghijklmnopqrstuvwx.mp4",
    async (route) => {
      await route.abort();
    }
  );
  await page.goto("/api/dev-login");
  await page.goto("/");
  const styles = await page
    .locator('link[rel="stylesheet"]')
    .evaluateAll((links: readonly { readonly outerHTML: string }[]) =>
      links
        .map((link: { readonly outerHTML: string }) => link.outerHTML)
        .join("")
    );
  const content = execFileSync("bun", ["tests/eve-video-renderer-fixture.ts"], {
    encoding: "utf-8",
  });
  await page.setContent(
    `<!doctype html><html class="dark"><head>${styles}</head><body class="bg-background text-foreground">${content}</body></html>`
  );
  await expect(
    page.getByText('Generating video: "Preparing prompt…"')
  ).toBeVisible();
  await expect(
    page.getByText('Generating video: "A tree in the wind"')
  ).toBeVisible();
  await expect(page.locator("video")).toHaveAttribute(
    "src",
    "/api/files/abcdefghijklmnopqrstuvwx.mp4"
  );
  await expect(page.getByRole("alert")).toHaveCount(3);
  await expect(page.getByText("Request declined.")).toBeVisible();
  /* oxlint-disable eslint/no-await-in-loop -- Viewport changes and screenshots operate on the same browser page. */
  for (const width of [1100, 390]) {
    await page.setViewportSize({ height: 850, width });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      animations: "disabled",
      fullPage: true,
      path: `tests/eve-results/screenshots/eve-video-states-${width}.png`,
    });
  }
  /* oxlint-enable eslint/no-await-in-loop */
});

test("native image renderer covers progress, completion and failure states", async ({
  page,
}) => {
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.route(
    "**/api/files/abcdefghijklmnopqrstuvwx.png",
    async (route) => {
      await route.fulfill({
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="320"><rect width="512" height="320" fill="white"/><rect x="176" y="80" width="160" height="160" fill="royalblue"/></svg>',
        contentType: "image/svg+xml",
      });
    }
  );
  await page.goto("/api/dev-login");
  await page.goto("/");
  const styles = await page
    .locator('link[rel="stylesheet"]')
    .evaluateAll((links: readonly { readonly outerHTML: string }[]) =>
      links
        .map((link: { readonly outerHTML: string }) => link.outerHTML)
        .join("")
    );
  const content = execFileSync(
    "bun",
    ["tests/eve-video-renderer-fixture.ts", "--image"],
    {
      encoding: "utf-8",
    }
  );
  await page.setContent(
    `<!doctype html><html class="dark"><head>${styles}</head><body class="bg-background text-foreground">${content}</body></html>`
  );
  await expect(
    page.getByText('Generating image: "Preparing prompt…"')
  ).toBeVisible();
  await expect(
    page.getByText('Generating image: "A tree in the wind"')
  ).toBeVisible();
  await expect(page.locator("img")).toHaveAttribute(
    "src",
    "/api/files/abcdefghijklmnopqrstuvwx.png"
  );
  await expect(page.getByRole("alert")).toHaveCount(3);
  await expect(page.getByText("Request declined.")).toBeVisible();
  /* oxlint-disable eslint/no-await-in-loop -- Viewport changes and screenshots operate on the same browser page. */
  for (const width of [1100, 390]) {
    await page.setViewportSize({ height: 850, width });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      animations: "disabled",
      fullPage: true,
      path: `tests/eve-results/screenshots/eve-image-states-${width}.png`,
    });
  }
  /* oxlint-enable eslint/no-await-in-loop */
});

test("native research renderer covers progress, clarification, report and failures", async ({
  page,
}) => {
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  await page.goto("/");
  const styles = await page
    .locator('link[rel="stylesheet"]')
    .evaluateAll((links: readonly { readonly outerHTML: string }[]) =>
      links
        .map((link: { readonly outerHTML: string }) => link.outerHTML)
        .join("")
    );
  const content = execFileSync(
    "bun",
    ["tests/eve-research-renderer-fixture.tsx"],
    { encoding: "utf-8" }
  );
  await page.setContent(
    `<!doctype html><html class="dark"><head>${styles}</head><body class="bg-background text-foreground">${content}</body></html>`
  );
  await expect(
    page.getByText("Which time period should the research cover?")
  ).toBeVisible();
  await expect(
    page.getByText("Research report", { exact: true })
  ).toBeVisible();
  await expect(
    page.getByText("Research complete. Report saved in the agent workspace.")
  ).toBeVisible();
  await expect(page.getByText("Request declined.")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(3);
  /* oxlint-disable eslint/no-await-in-loop -- Viewport changes and screenshots operate on the same browser page. */
  for (const width of [1100, 390]) {
    await page.setViewportSize({ height: 850, width });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      animations: "disabled",
      fullPage: true,
      path: `tests/eve-results/screenshots/eve-research-states-${width}.png`,
    });
  }
  /* oxlint-enable eslint/no-await-in-loop */
});

test("native MCP renderer covers pending, result, denial and errors", async ({
  page,
}, testInfo: Readonly<Pick<TestInfo, "outputPath">>) => {
  await page.route("https://unpkg.com/react-scan/**", async (route) => {
    await route.abort();
  });
  await page.goto("/api/dev-login");
  await page.goto("/");
  const styles = await page
    .locator('link[rel="stylesheet"]')
    .evaluateAll((links: readonly { readonly outerHTML: string }[]) =>
      links
        .map((link: { readonly outerHTML: string }) => link.outerHTML)
        .join("")
    );
  const bundlePath = testInfo.outputPath("mcp-fixture.js");
  execFileSync("bun", [
    "build",
    "tests/eve-mcp-renderer-fixture.tsx",
    "--target=browser",
    "--outfile",
    bundlePath,
  ]);
  await page.setContent(
    `<!doctype html><html class="dark"><head>${styles}</head><body class="bg-background text-foreground"><div id="fixture"></div></body></html>`
  );
  await page.addScriptTag({
    content: readFileSync(bundlePath, "utf-8"),
    type: "module",
  });
  const native = page.locator("#native-mcp");
  await expect(native.getByText("Connector unavailable")).toBeVisible();
  await expect(
    native.getByText("Archived output", { exact: false })
  ).toBeVisible();
  await expect(
    page.getByText("Internal model data", { exact: false })
  ).toHaveCount(0);
  await expect(
    page.locator("#removed-mcp").getByText("Result", { exact: true })
  ).toHaveCount(7);
  const buttons = native.getByRole("button", {
    name: /^(?:echo|value_\d+)\s*Completed$/u,
  });
  await expect(buttons).toHaveCount(6);
  await buttons.evaluateAll((nodes) => {
    for (const node of nodes) {
      if (node instanceof HTMLElement) {
        node.click();
      }
    }
  });
  await expect(native.getByText("Result", { exact: true })).toHaveCount(7);
  await expect(
    native.locator("pre:visible").filter({ hasText: "Hello MCP" }).first()
  ).toBeVisible();
  await expect(
    page.getByText("Internal model data", { exact: false })
  ).toHaveCount(0);

  await Promise.all(
    ["false", "0", "true", "null", '""'].map(async (value) => {
      await expect(
        page
          .locator("pre:visible")
          .filter({ hasText: new RegExp(`^${value}$`, "u") })
      ).toHaveCount(2);
    })
  );

  /* oxlint-disable eslint/no-await-in-loop -- Viewport changes and screenshots operate on the same browser page. */
  for (const width of [1100, 390]) {
    await page.setViewportSize({ height: 850, width });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      animations: "disabled",
      fullPage: true,
      path: `tests/eve-results/screenshots/eve-mcp-states-${width}.png`,
    });
  }
  /* oxlint-enable eslint/no-await-in-loop */
});

test("public tool projection preserves readable results without approval controls or private envelopes", async ({
  page,
}, testInfo: Readonly<Pick<TestInfo, "outputPath">>) => {
  await page.goto("/api/dev-login");
  await page.goto("/");
  const styles = await page
    .locator('link[rel="stylesheet"]')
    .evaluateAll((links: readonly { readonly outerHTML: string }[]) =>
      links
        .map((link: { readonly outerHTML: string }) => link.outerHTML)
        .join("")
    );
  const content = execFileSync("bun", ["tests/eve-public-tools.fixture.ts"], {
    encoding: "utf-8",
  });
  expect(content).not.toContain("owner-approval-secret");
  expect(content).not.toContain("runtime-private");
  expect(content).not.toContain("costUsd");
  await page.setContent(
    `<!doctype html><html class="dark"><head>${styles}</head><body class="bg-background text-foreground">${content}</body></html>`
  );
  // The static fixture has no client scroller to clear its initial scroll state.
  await page
    .locator('[data-slot="message-scroller-viewport"]')
    .evaluate((viewport) => {
      if (viewport instanceof HTMLElement) {
        delete viewport.dataset.pendingScroll;
      }
    });
  await expect(page.getByText(/"note": "Published note"/u)).toBeVisible();
  await expect(
    page.getByText("Waiting for input.", { exact: true })
  ).toBeVisible();
  await expect(
    page.getByText("Request declined.", { exact: true })
  ).toBeVisible();
  await expect(
    page.getByText("sample-notes.md", { exact: true })
  ).toBeVisible();
  await expect(
    page.getByText(
      "This tool result is unavailable in the shared conversation.",
      { exact: true }
    )
  ).toBeVisible();
  await expect(
    page.getByRole("button", { exact: true, name: "Approve" })
  ).toHaveCount(0);
  await page.setViewportSize({ height: 844, width: 390 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth)
  ).toBeLessThanOrEqual(390);
  await page.screenshot({
    animations: "disabled",
    fullPage: true,
    path: testInfo.outputPath("public-tool-states.png"),
  });
});
