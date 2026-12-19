import { firefox, webkit, expect as check } from "playwright/test";
import type { BrowserType } from "playwright/test";

const expect = check.configure({ timeout: 12_000 });
const docs = "/board/c/workspace/docs";
const [baseURL, storageState] = process.argv.slice(2);
if (!baseURL || !storageState) {
  throw new Error("Pass the installed Board URL and signed-in member state");
}

const mobile = async (type: BrowserType) => {
  const browser = await type.launch();
  try {
    const page = await browser.newPage({
      baseURL,
      storageState,
      viewport: { width: 390, height: 844 },
      hasTouch: true,
    });
    page.setDefaultTimeout(15_000);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(docs);
    const main = page.getByRole("region", { name: "docs", exact: true });
    const editor = main.getByRole("textbox", { name: "Message", exact: true });
    await editor.fill("Unsent mobile draft");
    await main
      .getByRole("article")
      .filter({ has: page.getByText("Publishing guide", { exact: true }) })
      .getByRole("button", { name: /repl/iu })
      .click();
    const thread = page.getByRole("region", { name: "Thread", exact: true });
    await expect(
      thread.getByText("Member feedback", { exact: true })
    ).toBeVisible();
    await expect(main).not.toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);
    const output = process.env.BOARD_CAPTURE_DIR;
    if (output !== undefined && output !== "") {
      await page.screenshot({ path: `${output}/thread-${type.name()}.png` });
    }
    await thread.getByRole("button", { name: "Close thread" }).click();
    await expect(editor).toHaveValue("Unsent mobile draft");
    await expect(
      main
        .getByRole("article")
        .getByText("Unsent mobile draft", { exact: true })
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await browser.close();
  }
};

await mobile(firefox);
await mobile(webkit);
