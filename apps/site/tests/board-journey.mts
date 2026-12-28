import { expect } from "playwright/test";
import type { Page, Request } from "playwright/test";

const reportNavigation = async (page: Page) => {
  console.error("Board navigation URL:", page.url());
  const snapshot = await page
    .locator("body")
    .ariaSnapshot({ timeout: 2000 })
    .catch(() => "Page snapshot unavailable");
  console.error("Board navigation page:", snapshot.slice(0, 12_000));
  const documentState = await page
    .evaluate(() => ({
      readyState: document.readyState,
      scripts: Array.from(document.scripts, (script) => script.src).filter(
        Boolean
      ),
      resources: performance
        .getEntriesByType("resource")
        .filter(
          (entry) =>
            entry instanceof PerformanceResourceTiming &&
            entry.initiatorType === "script"
        )
        .map((entry) => ({ name: entry.name, duration: entry.duration })),
    }))
    .catch(() => "Document unavailable");
  console.error("Board navigation document:", documentState);
};

// A CI runner network change can interrupt Next's script downloads after the
// document has returned HTTP 200. Retry that navigation only, keeping the
// same browser and assertions. All other failures propagate immediately.
export const loadWithNetworkRetry = async (
  page: Page,
  load: () => Promise<void>,
  ready: () => Promise<void>
) => {
  let networkChanged = false;
  const failed = (request: Request) => {
    if (
      ["document", "script"].includes(request.resourceType()) &&
      request.failure()?.errorText === "net::ERR_NETWORK_CHANGED"
    ) {
      networkChanged = true;
    }
  };
  page.on("requestfailed", failed);
  try {
    try {
      await load();
      await ready();
    } catch (error) {
      if (!networkChanged) {
        throw error;
      }
      console.warn("Retrying Board navigation after ERR_NETWORK_CHANGED");
      await load();
      await ready();
    }
  } catch (error) {
    await reportNavigation(page);
    throw error;
  } finally {
    page.off("requestfailed", failed);
  }
};

// Run the same interaction and ordering checks in the Create preview and a packed installation.
export const exerciseBoard = async (
  page: Page,
  snapshot?: (label: string) => Promise<void>
) => {
  const installed = snapshot === undefined;
  // A full reload in the installed app has to hydrate and refetch the thread.
  const afterReload = { timeout: 30_000 };
  const layout = page.getByTestId("board");
  const sidebar = layout.locator('[data-slot="sidebar"]').filter({
    has: page.getByRole("button", { name: "Search Board", exact: true }),
  });
  await expect(
    sidebar.locator('[data-slot="sidebar-header"]').getByRole("button", {
      name: "Search Board",
      exact: true,
    })
  ).toBeVisible();
  await expect(
    sidebar.locator('[data-slot="sidebar-footer"]').getByRole("button")
  ).toBeVisible();

  const main = layout.getByRole("region", { name: "docs", exact: true });
  const post = main.getByRole("textbox", {
    name: "Message",
    exact: true,
  });
  await post.fill("A post through Board");
  await main.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    main.getByText("A post through Board", { exact: true })
  ).toHaveCount(1);
  const sentId = await main
    .getByRole("article")
    .filter({
      hasText: "A post through Board",
    })
    .getAttribute("data-message-id");
  expect(sentId).toBeTruthy();
  const sent = main.locator(`[data-message-id="${sentId}"]`);
  await sent.getByRole("button", { name: "Message actions" }).click();
  await page.getByRole("menuitem", { name: "Edit message" }).click();
  const draft = sent.getByRole("textbox", { name: "Edit message" });
  await draft.fill("Keep this edit while reacting");
  await sent.getByRole("button", { name: "Add reaction" }).click();
  await page.getByRole("menuitem", { name: /thumbs up/u }).click();
  await expect(sent.getByRole("button", { name: /React with/u })).toBeVisible();
  await expect(draft).toHaveValue("Keep this edit while reacting");
  await sent.getByRole("button", { name: "Cancel", exact: true }).click();

  await main
    .getByRole("button", { name: /1 reply/iu })
    .first()
    .click();
  const thread = layout.getByRole("region", { name: "Thread", exact: true });
  await expect(
    thread.getByRole("article").getByText("Publishing guide", { exact: true })
  ).toBeVisible();
  const reply = thread.getByRole("textbox", { name: "Reply", exact: true });
  if (installed) {
    await expect(page).toHaveURL(/thread=[^&]+/u);
    await page
      .context()
      .grantPermissions(["clipboard-read", "clipboard-write"]);
    await thread.getByRole("button", { name: "Copy thread link" }).click();
    await expect
      .poll(
        async () =>
          await page.evaluate(async () => await navigator.clipboard.readText())
      )
      .toBe(page.url());
    await loadWithNetworkRetry(
      page,
      async () => {
        await page.reload();
      },
      async () => {
        await expect(reply).toBeVisible(afterReload);
      }
    );
    await thread
      .getByTestId("reply-composer")
      .locator('input[type="file"]')
      .setInputFiles({
        name: "installed-reply.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("Local Board attachment."),
      });
  }
  await reply.fill("A reply through Board");
  await thread.getByRole("button", { name: "Send", exact: true }).click();
  await expect(
    thread.getByText("A reply through Board", { exact: true })
  ).toHaveCount(1);
  await expect(main.getByRole("article")).toContainText([
    /Publishing guide[\s\S]*2 replies/u,
    /A post through Board/u,
  ]);
  if (installed) {
    const file = thread.getByRole("link", {
      name: "Download installed-reply.txt",
    });
    const href = await file.getAttribute("href");
    if (href === null) {
      throw new Error("The attached reply has no download link.");
    }
    const response = await page.request.get(new URL(href, page.url()).href);
    expect(await response.text()).toBe("Local Board attachment.");
  } else {
    await snapshot("Board with a channel and reply");
  }

  await thread
    .getByRole("button", { name: "Close thread", exact: true })
    .click();
  await main.getByRole("button", { name: "Create task", exact: true }).click();
  await post.fill("Check the Board interface");
  await main.getByRole("button", { name: "Send", exact: true }).click();
  await page.getByRole("button", { name: "Tasks", exact: true }).click();
  const tasks = page.getByRole("region", { name: "Tasks", exact: true });
  const openTask = tasks.getByRole("button", {
    name: /Check the Board interface/u,
  });
  await expect(openTask).toBeVisible();
  if (!installed) {
    await snapshot("Board task list");
  }
  await openTask.click();
  await thread.getByRole("button", { name: "Claim", exact: true }).click();
  const complete = thread.getByRole("button", {
    name: "Complete",
    exact: true,
  });
  await expect(complete).toBeEnabled();
  await thread.getByRole("button", { name: "Close thread" }).click();
  await openTask.click();
  await expect(complete).toBeEnabled();
  const warnsOnLeave = async () =>
    await page.evaluate(
      () =>
        !window.dispatchEvent(new Event("beforeunload", { cancelable: true }))
    );
  if (installed) {
    expect(await warnsOnLeave()).toBe(true);
    const other = await page.context().newPage();
    try {
      await loadWithNetworkRetry(
        other,
        async () => {
          await other.goto(page.url());
        },
        async () => {
          await expect(
            other.getByText(/Only the original tab can manage this claim/u)
          ).toBeVisible(afterReload);
        }
      );
      await expect(
        other.getByRole("button", { name: "Complete", exact: true })
      ).toHaveCount(0);
    } finally {
      await other.close();
    }
  }
  await thread.getByLabel("Task result").fill("Checked on desktop and mobile");
  await complete.click();
  await expect(thread.getByText("Checked on desktop and mobile")).toBeVisible();
  if (installed) {
    expect(await warnsOnLeave()).toBe(false);
  }
  await expect(
    thread.getByRole("article").getByText("completed", { exact: true })
  ).toBeVisible();
};
