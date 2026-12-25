import { assetDataUri } from "../../registry/src/tools/_shared/visual-fonts";
import { renderToStaticMarkup } from "react-dom/server";
import { Plugins, definePlugin, slot } from "@/chatjs/core/ui/slots";
import { MessageResponses } from "@/integrations/chat/slots";
import type { UiPlugin } from "@/chatjs/core/ui/slots";
import { expect, onTestFinished, test, vi } from "vitest";
import { page } from "vitest/browser";
import ChatPage from "@/app/(chat)/chat/[chatId]/page";
import ChatLayout from "@/app/(chat)/layout";
import type { ChatMessageProps } from "@/chatjs/core/chat/contracts";
import {
  connectorTranscripts,
  generatedImageTranscripts,
  publishedFileTranscripts,
  reportTrpc,
  researchFileTranscripts,
  nativeFileTranscripts,
  generatedVideoTranscripts,
  history,
  invoicesConversation,
  invoicesTranscripts,
  markdownTranscripts,
  invoicesTrpc,
  signedIn,
} from "./fixtures";
import { renderRoute } from "./render";

// Simulate each install at the generated module, including mounts outside route children.
const selection = vi.hoisted((): UiPlugin[] => []);
vi.mock(import("@/chatjs/generated/installed-app-ui"), async (original) => {
  const { installedAppPlugins } = await original();
  selection.push(...installedAppPlugins);
  return { installedAppPlugins: selection };
});

const selectPlugins = (plugins: readonly UiPlugin[]) => {
  const original = selection.splice(0, selection.length, ...plugins);
  onTestFinished(() => {
    selection.splice(0, selection.length, ...original);
  });
};

const without = (...ids: string[]) => {
  selectPlugins(selection.filter((plugin) => !ids.includes(plugin.id)));
};

const responseDetails = definePlugin({
  id: "fixture-responses",
  slots: [
    slot(
      MessageResponses,
      ({ branchId, messageId, disabled }: ChatMessageProps) => (
        <button
          type="button"
          disabled={disabled}
          data-branch-id={branchId}
          data-message-id={messageId}
        >
          Inspect response details
        </button>
      )
    ),
  ],
});

test("two providers of the same Markdown renderer fail with both plugin names", () => {
  const math = selection.find(
    (plugin) => plugin.streamdown?.math !== undefined
  );
  if (!math) {
    throw new Error("Missing math fixture");
  }
  expect(() =>
    renderToStaticMarkup(
      <Plugins plugins={[math, { ...math, id: "alternate-math" }]}>
        {null}
      </Plugins>
    )
  ).toThrow(/Markdown math.+streamdown-math and alternate-math/u);
});

for (const installed of [true, false]) {
  test(`Markdown response with optional renderers ${installed ? "installed" : "absent"}`, async () => {
    if (!installed) {
      without("streamdown-math", "streamdown-mermaid");
    }
    await renderRoute(
      <ChatLayout>
        <ChatPage
          params={Promise.resolve({ chatId: invoicesConversation.id })}
        />
      </ChatLayout>,
      {
        ...signedIn,
        path: `/chat/${invoicesConversation.chatId}`,
        params: { chatId: invoicesConversation.chatId },
        server: { conversation: invoicesConversation, conversations: history },
        transcripts: markdownTranscripts,
        trpc: invoicesTrpc,
      }
    );
    await expect.element(page.getByText("Area of a circle")).toBeVisible();
    if (installed) {
      await expect
        .poll(() => document.querySelector(".katex .katex-html"))
        .not.toBeNull();
      await expect
        .element(page.getByRole("img", { name: "Mermaid chart" }))
        .toHaveTextContent("Radius");
    } else {
      await expect
        .poll(() => document.querySelector("pre")?.textContent)
        .toContain("Radius --> Area");
      await expect.element(page.getByText(/A = .*r\^2/u)).toBeVisible();
      expect(
        document.querySelector('.katex, [data-streamdown="mermaid-block"]')
      ).toBeNull();
    }
    await page.screenshot({
      path: `__screenshots__/markdown-${installed ? "installed" : "bare"}.png`,
    });
  });
}

test("published file is downloadable without a matching viewer", async () => {
  without("spreadsheet-viewer");
  await renderRoute(
    <ChatLayout>
      <ChatPage params={Promise.resolve({ chatId: invoicesConversation.id })} />
    </ChatLayout>,
    {
      ...signedIn,
      path: `/chat/${invoicesConversation.chatId}`,
      params: { chatId: invoicesConversation.chatId },
      server: { conversation: invoicesConversation, conversations: history },
      transcripts: publishedFileTranscripts,
      trpc: invoicesTrpc,
    }
  );
  await expect
    .element(page.getByRole("button", { name: "Download report.xlsx" }))
    .toBeVisible();
  await expect
    .element(page.getByText("report.xlsx", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: /^Open /u }))
    .not.toBeInTheDocument();
  await page.screenshot({ path: "__screenshots__/published-file.png" });
});

test("plugin response content composes with core message actions", async () => {
  selectPlugins([...selection, responseDetails]);
  await renderRoute(
    <ChatLayout>
      <ChatPage params={Promise.resolve({ chatId: invoicesConversation.id })} />
    </ChatLayout>,
    {
      ...signedIn,
      path: `/chat/${invoicesConversation.chatId}`,
      params: { chatId: invoicesConversation.chatId },
      server: { conversation: invoicesConversation, conversations: history },
      transcripts: invoicesTranscripts,
      trpc: invoicesTrpc,
    }
  );
  const response = page
    .getByRole("button", { name: "Inspect response details" })
    .first();
  await expect.element(response).toBeVisible();
  await expect.element(response).toBeEnabled();
  await expect
    .element(response)
    .toHaveAttribute("data-branch-id", invoicesConversation.id);
  await expect.element(response).toHaveAttribute("data-message-id");
  await expect
    .element(page.getByRole("button", { name: "Edit message" }).first())
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Copy" }).first())
    .toBeVisible();
});

for (const media of ["image", "video"]) {
  for (const withViewer of [false, true]) {
    test(`${media} artifact actions with viewer=${withViewer}`, async () => {
      if (!withViewer) {
        without(`${media}-viewer`);
      }
      await renderRoute(
        <ChatLayout>
          <ChatPage
            params={Promise.resolve({ chatId: invoicesConversation.id })}
          />
        </ChatLayout>,
        {
          ...signedIn,
          path: `/chat/${invoicesConversation.chatId}`,
          params: { chatId: invoicesConversation.chatId },
          server: {
            conversation: invoicesConversation,
            conversations: history,
          },
          transcripts:
            media === "image"
              ? generatedImageTranscripts
              : generatedVideoTranscripts(
                  await assetDataUri(
                    new URL(
                      "../../registry/src/tools/generate-video/src/fixtures/blue.mp4",
                      import.meta.url
                    ).href,
                    "video/mp4"
                  )
                ),
          trpc: invoicesTrpc,
        }
      );
      await expect
        .element(
          page.getByRole("button", { name: `Download ${media}`, exact: true })
        )
        .toBeVisible();
      const open = page.getByRole("button", {
        name: `Open ${media}`,
        exact: true,
      });
      if (withViewer) {
        await open.click();
        await expect.element(page.getByRole("dialog")).toBeVisible();
        await page.screenshot({ path: `__screenshots__/${media}-viewer.png` });
        await page.getByRole("button", { name: "Close", exact: true }).click();
        await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
      } else {
        await expect.element(open).not.toBeInTheDocument();
        await page.screenshot({
          path: `__screenshots__/${media}-without-viewer.png`,
        });
      }
    });
  }
}

test("published spreadsheet opens through the optional viewer", async () => {
  const url = await assetDataUri(
    new URL(
      "../../registry/src/plugins/spreadsheet-viewer/fixtures/budget.xlsx",
      import.meta.url
    ).href,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  );
  const transcripts = Object.fromEntries(
    Object.entries(publishedFileTranscripts).map(([id, messages]) => [
      id,
      messages.map((message) => ({
        ...message,
        parts: message.parts.map((part) => ({
          ...part,
          output: { ...part.output, url },
        })),
      })),
    ])
  );
  await renderRoute(
    <ChatLayout>
      <ChatPage params={Promise.resolve({ chatId: invoicesConversation.id })} />
    </ChatLayout>,
    {
      ...signedIn,
      path: `/chat/${invoicesConversation.chatId}`,
      params: { chatId: invoicesConversation.chatId },
      server: { conversation: invoicesConversation, conversations: history },
      transcripts,
      trpc: invoicesTrpc,
    }
  );
  await page.getByRole("button", { name: "Open spreadsheet" }).click();
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await expect
    .element(page.getByRole("gridcell", { name: "Hosting", exact: true }))
    .toBeVisible();
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await expect
    .element(page.getByRole("gridcell", { name: "Launch plan", exact: true }))
    .toBeVisible();
  await page.screenshot({ path: "__screenshots__/spreadsheet-viewer.png" });
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await expect
    .element(page.getByRole("button", { name: "Download report.xlsx" }))
    .toBeVisible();
});

test("native execution output and uploaded spreadsheet use core presentation", async () => {
  await renderRoute(
    <ChatLayout>
      <ChatPage params={Promise.resolve({ chatId: invoicesConversation.id })} />
    </ChatLayout>,
    {
      ...signedIn,
      path: `/chat/${invoicesConversation.chatId}`,
      params: { chatId: invoicesConversation.chatId },
      server: { conversation: invoicesConversation, conversations: history },
      transcripts: nativeFileTranscripts,
      trpc: invoicesTrpc,
    }
  );
  await expect
    .element(page.getByText("Exit code: 0", { exact: true }))
    .toBeVisible();
  await page.screenshot({ path: "__screenshots__/native-bash.png" });
  await page.getByRole("button", { name: "Open spreadsheet" }).click();
  await expect
    .element(page.getByRole("gridcell", { name: "Hosting", exact: true }))
    .toBeVisible();
  await page.screenshot({ path: "__screenshots__/uploaded-spreadsheet.png" });
});

test("native research report is downloadable without a document editor", async () => {
  await renderRoute(
    <ChatLayout>
      <ChatPage params={Promise.resolve({ chatId: invoicesConversation.id })} />
    </ChatLayout>,
    {
      ...signedIn,
      path: `/chat/${invoicesConversation.chatId}`,
      params: { chatId: invoicesConversation.chatId },
      server: { conversation: invoicesConversation, conversations: history },
      transcripts: researchFileTranscripts,
      trpc: reportTrpc,
    }
  );
  await expect
    .element(page.getByRole("button", { name: "Download report.md" }))
    .toBeVisible();
  await expect.element(page.getByTestId("artifact")).not.toBeInTheDocument();
  await page.screenshot({ path: "__screenshots__/research-file.png" });
});

test.each([true, false])(
  "saved connector results with renderer installed %s",
  async (installed) => {
    if (!installed) {
      without("mcp");
    }
    await renderRoute(
      <ChatLayout>
        <ChatPage
          params={Promise.resolve({ chatId: invoicesConversation.id })}
        />
      </ChatLayout>,
      {
        ...signedIn,
        path: `/chat/${invoicesConversation.chatId}`,
        params: { chatId: invoicesConversation.chatId },
        server: { conversation: invoicesConversation, conversations: history },
        transcripts: connectorTranscripts,
        trpc: invoicesTrpc,
      }
    );
    const name = installed
      ? "inventory Completed"
      : "warehouse__inventory Completed";
    const result = page.getByRole("button", { name, exact: true });
    await expect.element(result).toBeVisible();
    if (installed) {
      await result.click();
    }
    await expect
      .element(page.getByText("Available in London", { exact: false }))
      .toBeVisible();
    await expect
      .element(page.getByText("Internal inventory context", { exact: false }))
      .not.toBeInTheDocument();
    await page.screenshot({
      path: `__screenshots__/connector-${installed ? "installed" : "removed"}.png`,
    });
  }
);
