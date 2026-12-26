import { expect } from "playwright/test";
import type { Page } from "playwright/test";

const path = "workspace/docs";
const url = `/board/c/${path}`;
export const channelTitle = "Developer guides";
const details = (page: Page) =>
  page.getByRole("button", { name: /^Channel details for #/u });
const dialog = (page: Page) => page.getByRole("dialog", { name: /^# /u });

export const verifyChannels = async (owner: Page, member: Page) => {
  await owner.goto(url);
  await details(owner).click();
  await dialog(owner)
    .getByRole("button", { name: "Edit channel name" })
    .click();
  await dialog(owner).getByLabel("Channel name").fill(channelTitle);
  await dialog(owner).getByRole("button", { name: "Save" }).click();
  await dialog(owner).getByRole("button", { name: "Edit topic" }).click();
  await dialog(owner).getByLabel("Topic").fill("Writing and reviewing docs");
  await dialog(owner).getByRole("button", { name: "Save" }).click();
  await expect(
    dialog(owner).getByText("Writing and reviewing docs")
  ).toBeVisible();
  await expect(
    dialog(owner).getByRole("button", { name: "Copy channel link" })
  ).toBeVisible();
  await owner.keyboard.press("Escape");
  const actions = (page: Page) =>
    page.getByRole("button", { name: `Actions for #${channelTitle}` });
  await actions(owner).click();
  await owner
    .getByRole("menuitem", { name: "Pin to top", exact: true })
    .click();
  await expect(
    owner
      .getByRole("button", { name: channelTitle, exact: true })
      .locator("svg")
  ).toBeVisible();
  await expect(
    owner.getByRole("heading", { name: channelTitle })
  ).toBeVisible();
  expect(new URL(owner.url()).pathname).toBe(url);

  await member.goto(url);
  await expect(
    member.getByText("Writing and reviewing docs", { exact: true })
  ).toBeVisible();
  await expect(
    member.getByPlaceholder(`Message #${channelTitle} or mention @agent…`)
  ).toBeVisible();
  await member.getByRole("button", { name: "Search Board" }).click();
  const filter = member
    .getByRole("dialog", { name: "Search Board" })
    .getByLabel("Channel", { exact: true });
  await expect(filter).toHaveValue(path);
  await expect(filter.locator("option:checked")).toHaveText(`#${channelTitle}`);
  await filter.selectOption({ label: "All channels" });
  const search = member.getByRole("dialog", { name: "Search Board" });
  await search
    .getByRole("combobox", { name: "Search Board messages" })
    .fill("Publishing guide");
  await expect(search.locator("mark").first()).toHaveText(/Publishing guide/iu);
  await member.keyboard.press("Escape");
  await details(member).click();
  await expect(
    dialog(member).getByRole("button", { name: /^Edit/u })
  ).toHaveCount(0);
  await member.keyboard.press("Escape");
  await actions(member).click();
  await expect(
    member.getByRole("menuitem", { name: "Pin to top", exact: true })
  ).toBeVisible();
  await member.getByRole("menuitem", { name: "Hide from sidebar" }).click();
  await expect(member.getByText("Hidden channels (1)")).toBeVisible();
  await member.reload();
  await expect(member.getByText("Hidden channels (1)")).toBeVisible();
  await expect(
    member.getByRole("heading", { name: channelTitle })
  ).toBeVisible();
  const change = async (data: unknown) => {
    const response = await member.request.post(
      "/api/workspace/board/channel-settings",
      {
        headers: {
          origin: new URL(member.url()).origin,
          "x-chatjs-board": "1",
        },
        data,
      }
    );
    return response.status();
  };
  expect(
    await change({
      path,
      position: "normal",
      details: { name: "Forbidden", topic: "" },
    })
  ).toBe(403);
  expect(await change({ path: "outside/docs", position: "hidden" })).toBe(404);
  expect(await change({ path: "workspace/missing", position: "hidden" })).toBe(
    404
  );
  await owner.reload();
  await expect(
    owner.getByRole("button", { name: channelTitle, exact: true })
  ).toBeVisible();
  await actions(owner).click();
  await expect(
    owner.getByRole("menuitem", { name: "Unpin from top" })
  ).toBeVisible();
  await owner.keyboard.press("Escape");
};
