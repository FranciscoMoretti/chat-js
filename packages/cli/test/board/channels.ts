import { expect } from "playwright/test";
import type { Page } from "playwright/test";

const path = "workspace/docs";
const url = `/board/c/${path}`;
export const channelTitle = "Developer guides";
const settings = (page: Page) =>
  page.getByRole("button", { name: "Channel settings" });
const dialog = (page: Page) =>
  page.getByRole("dialog", { name: "Channel settings" });

export const verifyChannels = async (owner: Page, member: Page) => {
  await owner.goto(url);
  await settings(owner).click();
  await dialog(owner).getByLabel("Display name").fill(channelTitle);
  await dialog(owner).getByLabel("Topic").fill("Writing and reviewing docs");
  await dialog(owner).getByLabel("In my sidebar").selectOption("pinned");
  await dialog(owner).getByRole("button", { name: "Save changes" }).click();
  await expect(
    owner.getByRole("heading", { name: channelTitle })
  ).toBeVisible();
  expect(new URL(owner.url()).pathname).toBe(url);

  await member.goto(url);
  await expect(
    member.getByText("Writing and reviewing docs", { exact: true })
  ).toBeVisible();
  await expect(
    member.getByPlaceholder(`Message #${channelTitle}…`)
  ).toBeVisible();
  await member.getByRole("button", { name: "Search Board" }).click();
  const filter = member
    .getByRole("dialog", { name: "Search Board" })
    .getByLabel("Channel");
  await expect(filter).toHaveValue(path);
  await expect(filter.locator("option:checked")).toHaveText(`#${channelTitle}`);
  await member.keyboard.press("Escape");
  await settings(member).click();
  await expect(dialog(member).getByLabel("Display name")).toHaveCount(0);
  await expect(dialog(member).getByLabel("In my sidebar")).toHaveValue(
    "normal"
  );
  await dialog(member).getByLabel("In my sidebar").selectOption("hidden");
  await dialog(member).getByRole("button", { name: "Save changes" }).click();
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
  await settings(owner).click();
  await expect(dialog(owner).getByLabel("In my sidebar")).toHaveValue("pinned");
  await owner.keyboard.press("Escape");
};
