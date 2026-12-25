import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import ChatPage from "@/app/(chat)/chat/[chatId]/page";
import ChatLayout from "@/app/(chat)/layout";
import {
  history,
  invoicesConversation,
  invoicesSearchTrpc,
  invoicesTranscripts,
  launchProject,
  signedIn,
} from "./pages/fixtures";
import { renderRoute } from "./pages/render";

test("the customized installed app composes Search, Projects and Feedback", async () => {
  const vote = vi.fn((input: { messageId: string; type: "up" | "down" }) => ({
    messageId: input.messageId,
    isUpvoted: input.type === "up",
  }));
  const assign = vi.fn(() => null);
  const { chatId } = invoicesConversation;
  await renderRoute(
    <ChatLayout>
      <ChatPage params={Promise.resolve({ chatId })} />
    </ChatLayout>,
    {
      ...signedIn,
      path: `/chat/${chatId}`,
      params: { chatId },
      server: { conversation: invoicesConversation, conversations: history },
      transcripts: invoicesTranscripts,
      trpc: {
        ...invoicesSearchTrpc,
        "feedback.vote": vote,
        "project.assign": assign,
      },
      viewports: ["desktop"],
    }
  );
  const toggle = page.getByRole("button", { name: "Toggle refunds" });
  const refund = page.getByRole("button", { name: "Refund order" });
  await expect.element(toggle).toBeVisible();
  await expect.element(refund).not.toBeInTheDocument();
  await toggle.click();
  await expect.element(refund).toBeVisible();
  await toggle.click();
  await expect.element(refund).not.toBeInTheDocument();
  await expect
    .element(page.getByRole("navigation", { name: "Studio navigation" }))
    .toBeVisible();
  await expect
    .element(page.getByRole("link", { name: launchProject.name, exact: true }))
    .toHaveAttribute("href", `/project/${launchProject.id}`);
  await userEvent.click(
    page.getByRole("button", { name: "Studio Search chats" })
  );
  await userEvent.fill(page.getByRole("combobox"), "invoice");
  await expect
    .element(page.getByText("Add an index to speed up your", { exact: false }))
    .toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Close search" }));
  const upvote = page
    .getByRole("group", { name: "Studio actions" })
    .getByRole("button", { name: "Studio Upvote Response" });
  await userEvent.click(upvote);
  await expect.element(upvote).toHaveAttribute("aria-pressed", "true");
  expect(vote).toHaveBeenCalledOnce();
  expect(vote.mock.calls[0][0]).toMatchObject({
    messageId: "msg-assistant-1",
    type: "up",
  });
  await page
    .getByRole("button", { name: `Chat menu: ${invoicesConversation.title}` })
    .click();
  await page.getByRole("menuitem", { name: "Move to project" }).click();
  const field = page.getByRole("combobox", { name: "Project", exact: true });
  await field.selectOptions(launchProject.id);
  await page.getByRole("button", { name: "Move", exact: true }).click();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  expect(assign).toHaveBeenCalledExactlyOnceWith({
    id: chatId,
    projectId: launchProject.id,
  });
});
