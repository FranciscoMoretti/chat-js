import { expect, test } from "@uiverify/playwright";

test("Board tasks render inline titles and a shared hold badge on a phone", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/create/preview?item=preview-board-tasks");
  await page.addStyleTag({
    content: "nextjs-portal { display: none !important; }",
  });
  const row = page
    .locator(".task-rows")
    .getByRole("link", { name: /Choose a title wrapping rule/u });
  await expect(row.locator("strong")).toHaveText(
    "Choose a title wrapping rule"
  );
  const hold = row.getByText("Needs Input", { exact: true });
  await expect(hold).toHaveAttribute("data-slot", "badge");
  const statuses = page.getByRole("navigation", { name: "Task status" });
  await expect(statuses).toHaveCSS("flex-wrap", "nowrap");
  await uiVerify.snapshot("Board mobile task queue with a needs input badge");

  await row.click();
  const thread = page.getByRole("complementary", { name: "Thread" });
  await expect(thread.locator("[data-task-hold-kind]").first()).toHaveText(
    "Needs Input"
  );
  await expect(thread.locator("[data-task-hold-kind]").first()).toHaveAttribute(
    "data-slot",
    "badge"
  );
  await thread.getByRole("button", { name: "Close (Esc)" }).click();

  const channel = page.getByPlaceholder("Channel", { exact: true });
  await channel.fill("project-factory/docs");
  await page.getByRole("option", { name: /project-factory\/docs/u }).click();
  await page
    .getByRole("textbox", { name: "Start a task…" })
    .fill(
      "## **Publish the maintainer guide** with *reviewed* examples, ~~outdated~~ notes, and `package.json`."
    );
  await page.getByRole("button", { name: "Start task", exact: true }).click();
  const newTask = page
    .locator(".task-rows")
    .getByRole("link", { name: /Publish the maintainer guide/u });
  const title = newTask.locator(".task-title-text");
  await expect(title.locator("strong")).toHaveText(
    "Publish the maintainer guide"
  );
  await expect(title.locator("em")).toHaveText("reviewed");
  await expect(title.locator("del")).toHaveText("outdated");
  await expect(title.locator("code")).toHaveText("package.json");
  await expect(title).toHaveCSS("-webkit-line-clamp", "2");
  expect(
    await title.evaluate((element) => element.getBoundingClientRect().height)
  ).toBeGreaterThan(
    await title.evaluate((element) =>
      Number(getComputedStyle(element).lineHeight.replace(/px$/u, ""))
    )
  );
});

test("an empty task filter offers a way back to open tasks", async ({
  page,
  uiVerify,
}) => {
  uiVerify.disableAutoSnapshot();
  await page.setViewportSize({ width: 1050, height: 780 });
  await page.goto("/create/preview?item=preview-board-tasks");
  await page.addStyleTag({
    content: "nextjs-portal { display: none !important; }",
  });
  await page
    .getByRole("navigation", { name: "Task status" })
    .getByRole("link", { name: "Failed" })
    .click();
  const empty = page.locator('[data-slot="empty"]');
  await expect(empty.getByText("No tasks match")).toBeVisible();
  await uiVerify.snapshot("Board empty task filter and recovery action");
  await empty.getByRole("button", { name: "Clear filters" }).click();
  await expect(empty).toBeHidden();
  await expect(
    page.getByRole("link", { name: /Choose a title wrapping rule/u })
  ).toBeVisible();
});
