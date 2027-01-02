import { attachmentPolicy } from "@/lib/eve/attachment-type";
import { takeSnapshot } from "@uiverify/vitest";
import { conversationOf, SessionNotActiveError } from "eve/client";
import { expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { TrpcFixtureError, route } from "./route";

import { rootChatId } from "@/chatjs/core/chat/contracts";
import ChatPage from "@/app/(chat)/chat/[chatId]/page";
import ChatLayout from "@/app/(chat)/layout";
import SharePage from "@/app/(chat)/share/[id]/page";

import { retainResponseGroupDraft } from "@/chatjs/plugins/parallel-responses/create-response-group";
import {
  prepareCreation,
  prepareSelectedCreation,
  saveCreationFollowUp,
  readCreationFollowUp,
} from "@/lib/conversations/pending-create";
import { eveMessageDelivery } from "@/lib/eve/message-delivery";
import type * as InstalledToolUI from "@/integrations/tools/ui";

import {
  cancelledActivityEvents,
  chatFailure,
  completedActivityEvents,
  connectionResultTranscripts,
  endedActivityEvents,
  failedReplyEvents,
  importedHistoryEvents,
  history,
  invoicesConversation,
  invoicesFollowupEvents,
  invoicesFollowupTrpc,
  invoicesScrollTranscripts,
  invoicesSearchTrpc,
  invoicesShared,
  invoicesTranscripts,
  invoicesTrpc,
  launchProject,
  pendingActivityEvents,
  steeringModelEvents,
  pendingActivityWithFirstAnswerEvents,
  questionTranscripts,
  session,
  signedIn,
  signInTranscripts,
  submittedActivityEvents,
  validatedToolTranscripts,
} from "./fixtures";
import { captureVariants, renderRoute } from "./render";

const conversation = (
  <ChatLayout>
    <ChatPage params={Promise.resolve({ chatId: invoicesConversation.id })} />
  </ChatLayout>
);
const request = {
  ...signedIn,
  path: `/chat/${invoicesConversation.chatId}`,
  params: { chatId: invoicesConversation.chatId },
  server: { conversation: invoicesConversation, conversations: history },
  transcripts: invoicesTranscripts,
  trpc: invoicesTrpc,
};

vi.mock("@/integrations/tools/ui", async (importOriginal) => {
  const { ui } = await importOriginal<typeof InstalledToolUI>();
  const { defineToolRenderer } =
    await import("@/chatjs/core/tools/define-renderer");
  const { z } = await import("zod");
  const outputSchema = z.object({
    variations: z.array(z.object({ color: z.string() })),
  });
  return {
    ui: {
      ...ui,
      "tool-fixtureSvg": defineToolRenderer({
        inputSchema: z.object({}),
        outputSchema,
        preliminarySchema: outputSchema,
        placement: "message",
        render: ({ tool }) =>
          tool.state === "output-available" ? (
            <div className="grid max-w-sm grid-cols-2 gap-2">
              {tool.output.variations.map(({ color }, index) => (
                <figure
                  aria-label={`${
                    tool.preliminary === true ? "Draft" : "Finished"
                  } variation ${index + 1}`}
                  className="rounded-md border p-2"
                  key={color}
                >
                  <svg viewBox="0 0 48 36" aria-hidden="true">
                    <circle cx="24" cy="18" r="12" fill={color} />
                  </svg>
                  <figcaption>Variation {index + 1}</figcaption>
                </figure>
              ))}
            </div>
          ) : null,
      }),
      "tool-fixtureUtility": defineToolRenderer({
        inputSchema: z.object({}),
        outputSchema: z.object({ status: z.string() }),
        preliminarySchema: z.object({ status: z.string() }),
        render: ({ tool }) =>
          tool.state === "output-available" ? (
            <p>{tool.output.status}</p>
          ) : null,
      }),
    },
  };
});

test("conversation", async () => {
  await renderRoute(conversation, request);
  await expect
    .poll(() =>
      document.querySelector('[data-slot="message-scroller-viewport"]')
    )
    .not.toBeNull();
  await expect
    .element(page.getByText("invoices_account_status_due_idx"))
    .toBeVisible();
  await expect
    .poll(() => document.querySelector('[data-role="user"]'))
    .not.toBeNull();
  await expect
    .poll(() => document.querySelector('[data-role="assistant"]'))
    .not.toBeNull();
  await expect
    .element(page.getByRole("textbox", { name: "Message" }))
    .toBeVisible();
});

test("opening a saved conversation shows the history loading state", async () => {
  await renderRoute(conversation, {
    ...request,
    agentStatus: "resuming",
    transcripts: {},
  });
  await expect
    .element(page.getByRole("textbox", { name: "Message" }))
    .toBeVisible();
  await expect
    .element(page.getByText("Loading conversation", { exact: true }))
    .toBeInTheDocument();
  await expect
    .element(page.getByTestId("message-assistant-loading"))
    .not.toBeInTheDocument();
});

test("a branch URL never renders the earlier version during replay", async () => {
  const [root] = invoicesTrpc["eve.branches"].branches;
  const id = "55555555-5555-4555-8555-555555555555";
  await renderRoute(conversation, {
    ...request,
    search: `?branch=${id}`,
    agentStatus: "resuming",
    transcripts: { ...invoicesTranscripts, delayed: [] },
    trpc: {
      ...invoicesTrpc,
      "eve.branches": {
        ...invoicesTrpc["eve.branches"],
        branches: [
          root,
          {
            ...root,
            id,
            operationId: id,
            parentBranchId: root.id,
            sessionId: "delayed",
            forkKind: "edit",
          },
        ],
      },
    },
  });
  await expect
    .element(page.getByRole("textbox", { name: "Message" }))
    .toBeVisible();
  await expect
    .element(page.getByText("invoices_account_status_due_idx"))
    .not.toBeInTheDocument();
  await page.screenshot({ path: "__screenshots__/branch-loading.png" });
});

test("the version picker lists an unopened edit and attaches only on selection", async () => {
  const [root] = invoicesTrpc["eve.branches"].branches;
  const [[source]] = Object.values(invoicesTranscripts);
  const id = "55555555-5555-4555-8555-555555555555";
  const draft = "Show open invoices only";
  await renderRoute(conversation, {
    ...request,
    search: `?branch=${root.id}`,
    transcripts: {
      ...invoicesTranscripts,
      unopened: [
        { id: "changed", role: "user", parts: [{ type: "text", text: draft }] },
      ],
    },
    trpc: {
      ...invoicesTrpc,
      "eve.branches": {
        ...invoicesTrpc["eve.branches"],
        branches: [
          root,
          {
            ...root,
            id,
            operationId: id,
            parentBranchId: root.id,
            sessionId: "unopened",
            forkKind: "edit",
            forkMessageId: source.id,
            forkPrefixLength: 0,
          },
        ],
      },
    },
  });
  const next = page.getByRole("button", { name: "Next version" });
  await expect.element(next).toBeEnabled();
  expect(route.agentEventHandlers.has("unopened")).toBe(false);
  await page.screenshot({ path: "__screenshots__/lazy-versions.png" });
  await next.click();
  await expect.element(page.getByText(draft, { exact: true })).toBeVisible();
  expect(route.agentEventHandlers.has("unopened")).toBe(true);
  await page.getByRole("button", { name: "Previous version" }).click();
  await expect
    .element(page.getByText("invoices_account_status_due_idx"))
    .toBeVisible();
});

test("busy without an active turn offers no Stop action", async () => {
  await renderRoute(conversation, {
    ...request,
    agentStatus: "streaming",
    events: {},
  });
  await expect
    .element(page.getByText("invoices_account_status_due_idx"))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Stop", exact: true }))
    .not.toBeInTheDocument();
  await page.getByTestId("multimodal-input").fill("Keep drafting");
  await expect
    .element(page.getByRole("button", { name: "Send", exact: true }))
    .toBeDisabled();
  await page.screenshot({ path: "__screenshots__/session-submitting.png" });
});

test("unavailable history offers recovery without exposing transport errors", async () => {
  await renderRoute(conversation, {
    ...request,
    agentError: "Private transport error",
    events: {},
    transcripts: {},
  });
  await expect
    .element(page.getByRole("button", { name: "Reconnect" }))
    .toBeVisible();
  await expect
    .element(page.getByText("Private transport error"))
    .not.toBeInTheDocument();
  await page.screenshot({ path: "__screenshots__/session-unavailable.png" });
});

test("validated tools preserve receipt results, failures and native fallbacks", async () => {
  await renderRoute(conversation, {
    ...request,
    transcripts: validatedToolTranscripts,
  });
  await expect
    .element(page.getByText("sample-notes.md", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("File storage unavailable."))
    .toBeVisible();
  await expect
    .element(page.getByText("External tool result retained.", { exact: false }))
    .toBeVisible();
  await expect
    .element(
      page.getByText("Historical text output retained.", { exact: false })
    )
    .toBeVisible();
  await expect
    .element(page.getByText("This tool result could not be displayed."))
    .not.toBeInTheDocument();
  await expect
    .element(
      page.getByText(
        "MCP tool failed. Check the connector in settings and try again."
      )
    )
    .not.toBeInTheDocument();
  await page.screenshot({ path: "__screenshots__/validated-tools.png" });
});

test("renders imported EVE attachments and completed tools", async () => {
  await renderRoute(conversation, {
    ...request,
    events: importedHistoryEvents,
    transcripts: {},
  });
  await expect
    .element(page.getByText("Archived invoice.pdf", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("Historical lookup result retained."))
    .toBeVisible();
});

test("reopening a chat after late binding restores only its own follow-up", async () => {
  const { ownerId, operationId } = invoicesConversation;
  const other = { operationId: crypto.randomUUID() };
  saveCreationFollowUp(sessionStorage, ownerId, "Follow up after leaving", {
    operationId,
  });
  saveCreationFollowUp(sessionStorage, ownerId, "Another chat", other);
  await renderRoute(conversation, request);
  await expect
    .element(page.getByTestId("multimodal-input"))
    .toHaveValue("Follow up after leaving");
  expect(readCreationFollowUp(sessionStorage, ownerId, { operationId })).toBe(
    ""
  );
  expect(readCreationFollowUp(sessionStorage, ownerId, other)).toBe(
    "Another chat"
  );
});

const restoreMarkdown = async (): Promise<void> => {
  sessionStorage.setItem(
    `chatjs.eve.composer:${invoicesConversation.ownerId}:${invoicesConversation.chatId}`,
    JSON.stringify({
      attachments: [
        {
          contentType: "text/markdown",
          digest: "fixture",
          name: "notes.md",
          url: "/api/files/abcdefghijklmnopqrstuvwx",
        },
      ],
      text: "Summarize the notes",
    })
  );
  await renderRoute(conversation, request);
  await expect
    .element(page.getByText("notes.md", { exact: true }))
    .toBeVisible();
};
test("a restored Markdown file can be sent from the composer", async () => {
  await restoreMarkdown();
  await expect
    .element(page.getByRole("button", { name: "Send", exact: true }))
    .toBeEnabled();
  await page.screenshot({ path: "__screenshots__/workspace-attachment.png" });
});
test("disabled workspace files can be removed from a restored draft", async () => {
  const previous = attachmentPolicy.allowWorkspaceFiles;
  attachmentPolicy.allowWorkspaceFiles = false;
  try {
    await restoreMarkdown();
    const send = page.getByRole("button", { name: "Send", exact: true });
    await expect.element(send).toBeDisabled();
    await expect
      .element(page.getByText(/Workspace files are disabled/u))
      .toBeVisible();
    await page.screenshot({ path: "__screenshots__/workspace-disabled.png" });
    await page
      .getByRole("button", { name: "Remove attachment", exact: true })
      .click();
    await expect.element(send).toBeEnabled();
  } finally {
    attachmentPolicy.allowWorkspaceFiles = previous;
  }
});

test("active native turn swaps Stop for Send when a follow-up is drafted", async () => {
  sessionStorage.setItem(
    `chatjs.eve.composer:${invoicesConversation.ownerId}:${invoicesConversation.chatId}`,
    JSON.stringify({
      attachments: [
        {
          contentType: "application/pdf",
          digest: "fixture",
          name: "Invoices.pdf",
          url: "/api/files/fixture.pdf",
        },
      ],
      text: "",
    })
  );
  await renderRoute(conversation, {
    ...request,
    agentStatus: "streaming",
    events: steeringModelEvents,
    transcripts: {
      [invoicesConversation.sessionId ?? ""]: [
        {
          id: "question",
          role: "user",
          parts: [{ type: "text", text: "Which invoices are overdue?" }],
        },
        { id: "pending", role: "assistant", parts: [] },
      ],
    },
  });
  await expect
    .element(page.getByTestId("message-assistant-loading"))
    .toBeVisible();
  // The streaming placeholder and its loading dot occupy one reply row.
  expect(document.querySelectorAll('[data-role="assistant"]')).toHaveLength(1);
  await captureVariants("waiting-for-reply");
  const composer = page.getByRole("textbox", { name: "Message", exact: true });
  const stop = page.getByRole("button", { name: "Stop", exact: true });
  const send = page.getByRole("button", { name: "Send", exact: true });
  await expect.element(composer).toHaveProperty("readOnly", false);
  await expect
    .element(page.getByTestId("model-selector"))
    .toHaveTextContent("GPT-5 mini");
  await expect.element(page.getByTestId("model-selector")).toBeDisabled();
  await expect.element(send).toBeEnabled();
  await expect.element(stop).not.toBeInTheDocument();
  await page
    .getByRole("button", { name: "Remove attachment", exact: true })
    .click();
  await expect.element(stop).toBeEnabled();
  await expect.element(send).not.toBeInTheDocument();
  await composer.fill("x".repeat(16_001));
  await expect
    .element(page.getByText("Messages must be at most 16,000 characters."))
    .toBeVisible();
  await expect.element(stop).toBeEnabled();
  await expect.element(send).not.toBeInTheDocument();
  await composer.fill("Can you also check last month?");
  await expect.element(composer).toHaveValue("Can you also check last month?");
  await expect.element(send).toBeEnabled();
  await expect.element(stop).not.toBeInTheDocument();
  await composer.fill("");
  await expect.element(stop).toBeEnabled();
  await composer.fill("Can you also check last month?");
  await expect.element(send).toBeEnabled();
  await page.screenshot({ path: "__screenshots__/native-thinking.png" });
});

test("cancelled native file and command operations show stopped states", async () => {
  await renderRoute(conversation, {
    ...request,
    transcripts: {
      [invoicesConversation.sessionId ?? ""]: [
        {
          id: "cancelled",
          role: "assistant",
          parts: [
            {
              type: "tool",
              kind: "tool",
              stepIndex: 0,
              callId: "write-file",
              name: "write_file",
              label: "Write file",
              state: "cancelled",
              input: { path: "/workspace/notes.md" },
            },
            {
              type: "tool",
              kind: "tool",
              stepIndex: 0,
              callId: "code",
              name: "bash",
              label: "Code",
              state: "cancelled",
              input: {},
            },
            {
              type: "tool",
              kind: "tool",
              stepIndex: 0,
              callId: "mcp",
              name: "fixture__search",
              label: "Search",
              state: "cancelled",
              input: {},
            },
            {
              type: "tool",
              kind: "tool",
              stepIndex: 0,
              callId: "blocked",
              name: "awaitingTool",
              label: "Awaiting",
              state: "blocked",
              input: {},
            },
            {
              type: "tool",
              kind: "tool",
              stepIndex: 0,
              callId: "declined",
              name: "web_search",
              label: "Search",
              state: "rejected",
              input: {},
            },
          ],
        },
      ],
    },
  });
  await expect
    .element(
      page.getByRole("button", { name: "write_file Error", exact: true })
    )
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "bash Error", exact: true }))
    .toBeVisible();
  await page.getByRole("button", { name: "bash Error", exact: true }).click();
  await expect.element(page.getByText("Tool stopped.").first()).toBeVisible();
  await expect
    .element(
      page.getByRole("button", { name: "fixture__search Error", exact: true })
    )
    .toBeVisible();
  await page
    .getByRole("button", { name: "awaitingTool Awaiting approval" })
    .click();
  await expect.element(page.getByText("Waiting for input.")).toBeVisible();
  await page
    .getByRole("button", { name: "web_search Denied", exact: true })
    .click();
  await expect.element(page.getByText("Request declined.")).toBeVisible();
  await page.screenshot({ path: "__screenshots__/native-stopped.png" });
});

test("mobile conversation can reveal the transcript below the composer", async () => {
  await renderRoute(conversation, {
    ...request,
    transcripts: invoicesScrollTranscripts,
    viewports: [],
  });
  await expect
    .element(page.getByText("invoices_account_status_due_idx"))
    .toBeVisible();
  await page.viewport(390, 844);
  const viewport = document.querySelector<HTMLElement>(
    '[data-slot="message-scroller-viewport"]'
  );
  if (!viewport) {
    throw new Error("Missing transcript viewport");
  }
  const composer = page.getByRole("textbox", { name: "Message" });
  await expect.element(composer).toBeVisible();
  await expect
    .poll(
      () =>
        composer.element().getBoundingClientRect().bottom - window.innerHeight
    )
    .toBeLessThanOrEqual(0);
  await expect
    .poll(() => viewport.scrollHeight > viewport.clientHeight)
    .toBe(true);
  await expect
    .poll(
      () =>
        viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight <
          8 ||
        document.querySelector<HTMLElement>(
          '[data-slot="message-scroller-button"]'
        )?.dataset.active === "true"
    )
    .toBe(true);
  viewport.dispatchEvent(
    new WheelEvent("wheel", { deltaY: -1000, bubbles: true })
  );
  viewport.scrollTo({ top: 0, behavior: "instant" });
  viewport.dispatchEvent(new Event("scroll"));
  await expect
    .element(page.getByRole("button", { name: "Scroll to end", exact: true }))
    .toBeVisible();
  const viewportTop = viewport.getBoundingClientRect().top;
  await takeSnapshot("mobile-transcript-scrolled-up");
  await page
    .getByRole("button", { name: "Scroll to end", exact: true })
    .click();
  await expect
    .poll(
      () => viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight
    )
    .toBeLessThan(2);
  expect(viewport.getBoundingClientRect().top).toBe(viewportTop);
});

test("display receipts settle with a fresh native agent wrapper", async () => {
  const { sessionId } = invoicesConversation;
  if (sessionId === null || sessionId === "") {
    throw new Error("The conversation fixture must have a native session.");
  }
  await renderRoute(conversation, {
    ...request,
    transcripts: Object.fromEntries(
      Object.entries(invoicesTranscripts).map(([id, messages]) => [
        id,
        messages.map((message) =>
          message.role === "user"
            ? { ...message, id: "delivery:user" }
            : message
        ),
      ])
    ),
    events: {
      [sessionId]: [
        {
          type: "delivery.consumed",
          meta: {
            position: { line: 1, index: 0 },
            at: "2026-10-18T10:00:00Z",
          },
          data: {
            parts: [{ kind: "text", text: "Question" }],
            deliveryId: "delivery",
            turnId: "turn_0",
          },
        },
      ],
    },
    trpc: {
      ...invoicesTrpc,
      "eve.messageDisplay": [
        { kind: "send", deliveryId: "delivery", selectedTool: null },
      ],
    },
  });
  await expect
    .element(page.getByText("invoices_account_status_due_idx"))
    .toBeVisible();
  await expect
    .element(page.getByRole("textbox", { name: "Message" }))
    .toBeVisible();
});

test("message opens in the inline editor", async () => {
  await renderRoute(conversation, {
    ...request,
    transcripts: Object.fromEntries(
      Object.entries(invoicesTranscripts).map(([id, messages]) => [
        id,
        messages.map((message) =>
          message.role === "assistant"
            ? {
                ...message,
                parts: [{ type: "text", text: "Add an index for this query." }],
              }
            : message
        ),
      ])
    ),
  });
  await page.getByRole("button", { name: "Edit message" }).first().click();
  await expect
    .element(page.getByRole("button", { name: "Cancel edit" }))
    .toBeVisible();
  await expect
    .element(page.getByRole("textbox", { name: "Message" }).first())
    .toHaveValue(invoicesConversation.firstMessage);
  await expect
    .element(page.getByText(/Replace this message in a new branch/u))
    .not.toBeInTheDocument();
});

test("model picker keeps the selected response count when reopened", async () => {
  await renderRoute(conversation, request);
  await page.getByTestId("model-selector").click();
  const multipleModels = page.getByRole("switch", {
    name: "Use Multiple Models",
  });
  await multipleModels.click();
  await page.getByRole("button", { name: /^1× /u }).click();
  await page.getByRole("menuitem", { exact: true, name: "2x" }).click();
  await expect.element(multipleModels).toBeChecked();
  await expect
    .element(page.getByRole("button", { name: /^2× /u }))
    .toBeVisible();
  await page.screenshot({
    path: "__screenshots__/comparison-model-picker.png",
  });
  await userEvent.keyboard("{Escape}");
  await expect.element(multipleModels).not.toBeInTheDocument();
  await page.getByTestId("model-selector").click();
  await expect.element(multipleModels).toBeChecked();
  await expect
    .element(page.getByRole("button", { name: /^2× /u }))
    .toBeVisible();
  await expect
    .element(page.getByText(/Each model replies in its own branch/u))
    .not.toBeInTheDocument();
});

test("conversation whose creation was never confirmed", async () => {
  await renderRoute(conversation, {
    ...request,
    server: {
      conversation: {
        ...invoicesConversation,
        sessionId: null,
        state: "uncertain",
      },
      conversations: history,
    },
  });
  await expect
    .element(
      page.getByText("Open the tab where you sent your message", {
        exact: false,
      })
    )
    .toBeVisible();
});

test("conversation inside a project", async () => {
  await renderRoute(conversation, {
    ...request,
    trpc: {
      ...invoicesTrpc,
      "eve.get": {
        ...invoicesTrpc["eve.get"],
        parentHref: `/project/${launchProject.id}`,
      },
      "project.forChat": launchProject,
      "project.getById": launchProject,
    },
  });
  await expect
    .element(
      page
        .getByRole("navigation", { name: "breadcrumb" })
        .getByRole("link", { name: launchProject.name })
    )
    .toBeVisible();
  const sidebar = document.querySelector<HTMLElement>(
    '[data-slot="sidebar"] [data-slot="scroll-area-viewport"]'
  );
  if (!sidebar) {
    throw new Error("Missing sidebar viewport");
  }
  await expect
    .element(page.elementLocator(sidebar).getByText("Billing service"))
    .toBeVisible();
  await expect
    .element(
      page.elementLocator(sidebar).getByText("Onboarding email sequence ideas")
    )
    .toBeVisible();
  await expect
    .poll(() => sidebar.scrollHeight > sidebar.clientHeight)
    .toBe(true);
  sidebar.scrollTop = 20;
  await expect.poll(() => sidebar.scrollTop).toBeGreaterThan(0);
});

test("conversation with an interrupted connection", async () => {
  await renderRoute(conversation, {
    ...request,
    agentError: chatFailure,
  });
  const notice = page
    .getByRole("alert")
    .filter({ hasText: "Connection interrupted" });
  await expect
    .element(notice.getByRole("button", { name: "Reconnect" }))
    .toBeVisible();
  await expect.element(page.getByText(chatFailure)).not.toBeInTheDocument();
  await page.viewport(390, 844);
  const alert = notice.element();
  expect(alert.scrollWidth).toBeLessThanOrEqual(alert.clientWidth);
  expect(alert.getBoundingClientRect().right).toBeLessThanOrEqual(390);
  await page.screenshot({ path: "__screenshots__/conversation-error.png" });
});

test("conversation with an interrupted reply", async () => {
  await renderRoute(conversation, {
    ...request,
    agentError: Object.assign(new Error(chatFailure), { name: "MODEL_FAILED" }),
    events: failedReplyEvents,
  });
  const notice = page
    .getByRole("alert")
    .filter({ hasText: "Reply interrupted" });
  await expect
    .element(notice.getByText("Try sending your message again."))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Reconnect" }))
    .not.toBeInTheDocument();
  await expect.element(page.getByText(chatFailure)).not.toBeInTheDocument();
});

test("a lost connection offers Reconnect even after a failed reply", async () => {
  await renderRoute(conversation, {
    ...request,
    agentError: "The stream disconnected.",
    events: failedReplyEvents,
  });
  const notice = page
    .getByRole("alert")
    .filter({ hasText: "Connection interrupted" });
  await expect
    .element(notice.getByRole("button", { name: "Reconnect" }))
    .toBeEnabled();
  await expect
    .element(page.getByText("Reply interrupted"))
    .not.toBeInTheDocument();
});

test.each([
  {
    title: "We couldn’t confirm delivery",
    action: "Reconnect",
  },
  {
    title: "Message not sent",
    rejection: "Insufficient credits",
    action: "Restore draft",
  },
  {
    title: "Message not sent",
    rejection: "Usage reconciliation is busy.",
    retryable: true,
    action: "Retry message",
  },
])(
  "send recovery offers $action",
  async ({ title, rejection, retryable, action }) => {
    const { sessionId } = invoicesConversation;
    if (sessionId === null) {
      throw new Error("The fixture needs a session.");
    }
    const draft = "Could you check the pending invoices again?";
    const pending = eveMessageDelivery.begin(sessionStorage, sessionId, {
      attachments: [],
      message: draft,
    });
    if (rejection !== undefined) {
      eveMessageDelivery.reject(
        sessionStorage,
        sessionId,
        pending,
        rejection,
        retryable
      );
    }
    await renderRoute(conversation, {
      ...request,
      agentError: chatFailure,
      trpc: { ...invoicesTrpc, "eve.sendReceipt": null },
    });
    const notice = page.getByRole("alert").filter({ hasText: title });
    await expect.element(notice.getByText(draft)).toBeVisible();
    await expect
      .element(notice.getByRole("button", { name: action }))
      .toBeVisible();
    expect(page.getByRole("alert").elements()).toHaveLength(1);
    await expect.element(page.getByText(chatFailure)).not.toBeInTheDocument();
    if (action === "Reconnect") {
      await page.viewport(390, 844);
      await page.screenshot({ path: "__screenshots__/send-recovery.png" });
    }
  }
);

test("chat load failure hides server details and offers reload", async () => {
  const detail = "Internal query failed";
  await renderRoute(conversation, {
    ...request,
    trpc: {
      ...invoicesTrpc,
      "eve.branches": new TrpcFixtureError("INTERNAL_SERVER_ERROR", detail),
    },
  });
  await expect
    .element(page.getByRole("alert"))
    .toHaveTextContent("Couldn’t load this chat.");
  await expect
    .element(page.getByRole("button", { name: "Reload", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText(detail, { exact: false }))
    .not.toBeInTheDocument();
  await page.screenshot({ path: "__screenshots__/chat-load-error.png" });
});

const unconfirmed = {
  ...invoicesConversation,
  sessionId: null,
  state: "uncertain" as const,
};

test("pending creation reload recovers only the addressed message", async () => {
  const { operationId } = prepareCreation(
    sessionStorage,
    session.user.id,
    "Recover this message"
  );
  saveCreationFollowUp(sessionStorage, session.user.id, "Only this follow-up", {
    operationId,
  });
  prepareCreation(sessionStorage, session.user.id, "Another attempt");
  const chatId = rootChatId(session.user.id, operationId);
  globalThis.history.replaceState(null, "", `/chat/${chatId}`);
  await renderRoute(
    <ChatLayout>
      <ChatPage params={Promise.resolve({ chatId })} />
    </ChatLayout>,
    {
      ...signedIn,
      path: `/chat/${chatId}`,
      params: { chatId },
    }
  );
  await expect
    .element(page.getByRole("button", { name: "Try again" }))
    .toBeVisible();
  await expect.element(page.getByText("Recover this message")).toBeVisible();
  await expect
    .element(page.getByText("Another attempt"))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByTestId("multimodal-input"))
    .toHaveValue("Only this follow-up");
  await captureVariants("pending-creation");
});

test("conversation whose creation is unconfirmed, with the request saved here", async () => {
  const saved = prepareCreation(
    sessionStorage,
    session.user.id,
    invoicesConversation.firstMessage,
    invoicesConversation.initialModelId ?? undefined
  );
  await renderRoute(conversation, {
    ...request,
    server: {
      conversation: { ...unconfirmed, operationId: saved.operationId },
      conversations: history,
    },
  });
  await expect
    .element(page.getByText("We couldn’t confirm delivery."))
    .toBeVisible();
});

const shared = (
  <ChatLayout>
    <SharePage params={Promise.resolve({ id: invoicesConversation.id })} />
  </ChatLayout>
);

test("shared conversation", async () => {
  await renderRoute(shared, {
    path: `/share/${invoicesConversation.id}`,
    server: { transcript: invoicesShared },
  });
  await expect
    .element(page.getByText("invoices_account_status_due_idx"))
    .toBeVisible();
  await expect
    .element(
      page.getByText(
        "Shared conversations are read-only. Workspace access is private to the owner."
      )
    )
    .toBeVisible();
});

test("shared conversation, signed in", async () => {
  await renderRoute(shared, {
    ...signedIn,
    path: `/share/${invoicesConversation.id}`,
    server: { conversations: history, transcript: invoicesShared },
  });
  await expect
    .element(page.getByText("invoices_account_status_due_idx"))
    .toBeVisible();
  await expect
    .element(page.getByRole("textbox", { name: "Message", exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(
      page.getByRole("button", {
        name: /^(?:Edit message|Regenerate response|Upvote Response|Downvote Response)$/u,
      })
    )
    .not.toBeInTheDocument();
  await expect
    .element(page.getByText("google/gemini-2.5-flash-lite", { exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "Save to your chats" }))
    .not.toBeInTheDocument();
  await expect
    .element(
      page.getByText(
        "Shared conversations are read-only. Workspace access is private to the owner."
      )
    )
    .toBeVisible();
});

test("owner can select or write a question answer while the native turn stays open", async () => {
  await renderRoute(conversation, {
    ...request,
    agentStatus: "ready",
    transcripts: questionTranscripts,
  });
  await expect
    .element(page.getByText("Which invoice issue should we investigate?"))
    .toBeVisible();
  const choice = page.getByRole("radio", { name: /Query performance/u });
  await choice.click();
  await expect.element(choice).toBeChecked();
  const answer = page.getByRole("textbox", { name: "Your answer" });
  await answer.fill(
    "Compare overdue invoices across accounts\nInclude payment terms"
  );
  await expect.element(choice).not.toBeChecked();
  await expect
    .element(answer)
    .toHaveValue(
      "Compare overdue invoices across accounts\nInclude payment terms"
    );
  await expect
    .element(page.getByRole("button", { name: "Submit answer" }))
    .toBeEnabled();
  await expect
    .element(page.getByRole("textbox", { name: "Message", exact: true }))
    .toBeVisible();
});

test("owner can answer approval while the native turn stays open", async () => {
  await renderRoute(conversation, {
    ...request,
    agentStatus: "ready",
    transcripts: {
      [invoicesConversation.sessionId ?? ""]: [
        {
          id: "approval-message",
          role: "assistant",
          parts: [
            {
              type: "tool",
              kind: "tool",
              stepIndex: 0,
              name: "createTextDocument",
              label: "createTextDocument",
              callId: "delete-call",
              state: "approval",
              input: { title: "Invoice notes" },
              interaction: {
                interactionId: "delete-request",
                turnId: "fixture-turn",
                stepIndex: 0,
                status: "open",
                request: {
                  kind: "approval",
                  display: "confirmation",
                  prompt: "Approve this tool?",
                  options: [
                    { id: "approve", label: "Approve" },
                    { id: "deny", label: "Cancel" },
                  ],
                },
              },
            },
          ],
        },
      ],
    },
  });
  await expect
    .element(page.getByRole("button", { name: "Approve", exact: true }))
    .toBeEnabled();
  await expect
    .element(page.getByRole("button", { name: "Cancel", exact: true }))
    .toBeEnabled();
});

test("native activity keeps both questions and approval answerable while working", async () => {
  await renderRoute(conversation, {
    ...request,
    agentStatus: "streaming",
    events: pendingActivityEvents,
    transcripts: {},
  });
  const activity = page.getByRole("button", { name: "Working 4 steps" });
  await expect.element(activity).toHaveAttribute("aria-expanded", "true");
  await activity.click();
  await expect.element(activity).toHaveAttribute("aria-expanded", "false");
  await expect
    .element(page.getByRole("button", { name: /lookup_invoices/u }))
    .not.toBeInTheDocument();

  const period = page.getByRole("button", { name: "Last month", exact: true });
  const format = page.getByRole("button", { name: "Summary", exact: true });
  const approve = page.getByRole("button", {
    name: "Approve publication",
    exact: true,
  });
  await expect.element(period).toBeEnabled();
  await expect.element(format).toBeEnabled();
  await expect.element(approve).toBeEnabled();
  await page.screenshot({ path: "__screenshots__/native-activity-busy.png" });

  await period.click();
  await format.click();
  await approve.click();
  await expect
    .poll(() => route.agentAnswers)
    .toEqual([
      { interactionId: "period", optionId: "month" },
      { interactionId: "format", optionId: "summary" },
      { interactionId: "publish-approval", optionId: "approve" },
    ]);
});

test("native replay keeps submitted answers distinct from settled outcomes", async () => {
  await renderRoute(conversation, {
    ...request,
    events: submittedActivityEvents,
    transcripts: {},
  });
  const activity = page.getByRole("button", {
    name: /Waiting for you.*1 of 4 failed/u,
  });
  await expect.element(activity).toHaveAttribute("aria-expanded", "true");
  await activity.click();
  await expect
    .element(page.getByRole("button", { name: "Stop", exact: true }))
    .toBeEnabled();
  await expect
    .element(page.getByText("Last month", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("Answered", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("Summary", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("Response submitted", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("Declined", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("Notion connected.", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("Linear authorization timed out.", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Summary", exact: true }))
    .not.toBeInTheDocument();
  await page.screenshot({ path: "__screenshots__/native-activity-replay.png" });
});

test("the native optimistic answer and its sibling's submitted answer both lock their own question", async () => {
  const { sessionId } = invoicesConversation;
  if (sessionId === null || sessionId === "") {
    throw new Error("The conversation fixture must have a native session.");
  }
  const events = pendingActivityWithFirstAnswerEvents[sessionId];
  const { messages } = conversationOf(events);
  const liveTranscripts = {
    [sessionId]: messages.map((message) => ({
      ...message,
      parts: message.parts.map((part) => {
        if (
          part.type !== "tool" ||
          part.interaction?.interactionId !== "format"
        ) {
          return part;
        }
        return {
          ...part,
          interaction: {
            ...part.interaction,
            answer: { interactionId: "format", optionId: "summary" },
          },
        };
      }),
    })),
  };
  await renderRoute(conversation, {
    ...request,
    agentStatus: "streaming",
    events: pendingActivityWithFirstAnswerEvents,
    liveTranscripts,
    transcripts: {},
    viewports: [],
  });
  await expect
    .element(page.getByText("Last month", { exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("Summary", { exact: true }))
    .toBeVisible();
  await expect
    .poll(
      () => page.getByText("Response submitted", { exact: true }).all().length
    )
    .toBe(2);
  await expect
    .element(page.getByRole("button", { name: "Last month", exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: "Summary", exact: true }))
    .not.toBeInTheDocument();
  await expect
    .element(
      page.getByRole("button", { name: "Approve publication", exact: true })
    )
    .toBeEnabled();
});

test("completed native activity shows timing and keeps the original tool details", async () => {
  await renderRoute(conversation, {
    ...request,
    events: completedActivityEvents,
    transcripts: {},
    trpc: { ...request.trpc, "followupSuggestions.get": null },
  });
  const activity = page.getByRole("button", {
    name: /Worked for \d+s 1 of 4 failed/u,
  });
  await expect.element(activity).toHaveAttribute("aria-expanded", "false");
  await expect
    .element(page.getByText("Answered", { exact: true }).last())
    .toBeVisible();
  await expect
    .element(page.getByText("Response submitted", { exact: true }))
    .not.toBeInTheDocument();
  await page.screenshot({
    path: "__screenshots__/native-activity-summary.png",
  });
  await activity.click();
  await page
    .getByRole("button", { name: "lookup_invoices Error", exact: true })
    .click();
  await expect
    .element(page.getByText("Invoice lookup is unavailable."))
    .toBeVisible();
  await expect.element(page.getByText(/"status": "overdue"/u)).toBeVisible();
  await page.screenshot({
    path: "__screenshots__/native-activity-expanded.png",
  });
  await activity.click();
  await expect.element(activity).toHaveAttribute("aria-expanded", "false");
  // Clicking the offscreen summary can scroll the transcript up. Only press
  // End when it will scroll, since a no-op keypress releases auto-follow.
  const viewport = activity
    .element()
    .closest<HTMLElement>('[data-slot="message-scroller-viewport"]');
  if (!viewport) {
    throw new Error("Missing transcript viewport");
  }
  if (viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight >= 2) {
    await userEvent.keyboard("{End}");
  }
});

test.each([
  ["restoring", { agentStatus: "resuming", events: pendingActivityEvents }],
  ["cancelled", { events: cancelledActivityEvents }],
  ["ended", { events: endedActivityEvents }],
  [
    "inactive",
    { agentError: new SessionNotActiveError(), events: pendingActivityEvents },
  ],
] satisfies readonly [string, Parameters<typeof renderRoute>[1]][])(
  "native interaction controls are disabled when %s",
  async (state, agent) => {
    await renderRoute(conversation, {
      ...request,
      ...agent,
      transcripts: {},
      viewports: state === "restoring" ? ["desktop", "mobile"] : [],
    });
    await expect
      .element(page.getByRole("button", { name: "Last month", exact: true }))
      .toBeDisabled();
    await expect
      .element(
        page.getByRole("button", { name: "Approve publication", exact: true })
      )
      .toBeDisabled();
    if (state === "restoring") {
      await page.screenshot({
        path: "__screenshots__/native-activity-restoring.png",
      });
    }
  }
);

test("lost branch response keeps source recovery visible instead of selecting the newest branch", async () => {
  prepareCreation(
    sessionStorage,
    session.user.id,
    "Replacement awaiting recovery",
    invoicesConversation.initialModelId ?? undefined,
    {
      branchId: invoicesConversation.id,
      fork: { branchId: invoicesConversation.id },
      forkKind: "edit",
    }
  );
  const otherId = "59b3709e-a5d7-4654-a52e-59b27302e30c";
  prepareCreation(
    sessionStorage,
    session.user.id,
    "Other pending branch",
    undefined,
    {
      branchId: otherId,
      fork: { branchId: otherId },
      forkKind: "edit",
    }
  );
  const [source] = invoicesTrpc["eve.branches"].branches;
  await renderRoute(conversation, {
    ...request,
    transcripts: {
      ...invoicesTranscripts,
      ses_newer: Object.values(invoicesTranscripts)[0],
    },
    trpc: {
      ...invoicesTrpc,
      "eve.branches": {
        ...invoicesTrpc["eve.branches"],
        branches: [
          {
            ...source,
            id: otherId,
            sessionId: "ses_newer",
            parentBranchId: source.id,
            createdAt: new Date("2027-01-01"),
          },
          source,
        ],
      },
    },
  });
  await expect
    .element(page.getByRole("button", { name: "Retry version" }))
    .toBeVisible();
  await expect
    .element(page.getByRole("region", { name: "Version recovery" }))
    .toHaveTextContent("Replacement awaiting recovery");
  await page.screenshot({ path: "__screenshots__/version-retry.png" });
});

test("a failed edit stays in the source message before reload", async () => {
  await renderRoute(conversation, request);
  const log = page.getByRole("log");
  await log.getByRole("button", { name: "Edit message" }).first().click();
  const editor = log.getByRole("textbox", { name: "Message" });
  const draft = "Revise my summary";
  await editor.fill(draft);
  const fetcher = globalThis.fetch;
  const mock = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input, init) => {
      if (input === "/api/agent-conversations") {
        return new Response(null, { status: 503 });
      }
      return await fetcher(input, init);
    });
  try {
    await log.getByRole("button", { name: "Send", exact: true }).click();
    await expect
      .element(log.getByRole("button", { name: "Retry version" }))
      .toBeEnabled();
    await expect.element(editor).toHaveValue(draft);
    expect(page.getByText(draft, { exact: true }).elements()).toEqual([
      editor.element(),
    ]);
    await expect
      .element(log.getByRole("alert"))
      .toHaveTextContent("We couldn’t confirm your edit.");
  } finally {
    mock.mockRestore();
  }
});

test("a recovered regeneration belongs to its original answer", async () => {
  const source = Object.values(invoicesTranscripts)[0].find(
    (message) => message.role === "user"
  );
  if (!source) {
    throw new Error("Missing original prompt");
  }
  const draft = "Regeneration should never repeat this prompt";
  prepareCreation(
    sessionStorage,
    session.user.id,
    draft,
    invoicesConversation.initialModelId ?? undefined,
    {
      branchId: invoicesConversation.id,
      fork: { branchId: invoicesConversation.id, beforeMessageId: source.id },
      forkKind: "regenerate",
    }
  );
  await renderRoute(conversation, request);
  const recovery = page
    .getByRole("log")
    .getByRole("region", { name: "Version recovery" });
  await expect
    .element(recovery.getByRole("button", { name: "Retry version" }))
    .toBeEnabled();
  expect(
    page.getByRole("region", { name: "Version recovery" }).elements()
  ).toHaveLength(1);
  await expect.element(page.getByText(draft)).not.toBeInTheDocument();
  await expect
    .element(recovery.getByText("We couldn’t confirm the new reply."))
    .toBeVisible();
  await page.screenshot({ path: "__screenshots__/inline-regeneration.png" });
});

test("an interrupted attachment edit recovers only inside the original turn", async () => {
  const source = Object.values(invoicesTranscripts)[0].find(
    (message) => message.role === "user"
  );
  if (!source) {
    throw new Error("Missing edit source");
  }
  const draft = "Update my invoice summary";
  const operation = prepareCreation(
    sessionStorage,
    session.user.id,
    [
      { type: "text", text: draft },
      {
        type: "file",
        filename: "summary.md",
        mediaType: "text/markdown",
        data: "/api/files/abcdefghijklmnopqrstuvwx",
      },
    ],
    invoicesConversation.initialModelId ?? undefined,
    {
      branchId: invoicesConversation.id,
      fork: { branchId: invoicesConversation.id, beforeMessageId: source.id },
      forkKind: "edit",
    }
  );
  await renderRoute(conversation, request);
  const log = page.getByRole("log");
  const editor = log.getByRole("textbox", { name: "Message" });
  const retry = log.getByRole("button", { name: "Retry version" });
  await expect.element(editor).toHaveValue(draft);
  await expect.element(editor).toHaveProperty("readOnly", true);
  await expect.element(retry).toBeEnabled();
  expect(page.getByText(draft, { exact: true }).elements()).toEqual([
    editor.element(),
  ]);
  await expect
    .element(log.getByRole("alert"))
    .toHaveTextContent("We couldn’t confirm your edit.");
  const fetcher = globalThis.fetch;
  const release = Promise.withResolvers<null>();
  const bodies: string[] = [];
  const mock = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input, init) => {
      if (input !== "/api/agent-conversations") {
        return await fetcher(input, init);
      }
      if (typeof init?.body === "string") {
        bodies.push(init.body);
      }
      await release.promise;
      return Response.json(
        { error: "Internal detail", code: "spending_check_unavailable" },
        { status: 503 }
      );
    });
  try {
    await retry.click();
    await expect.element(log.getByText(draft, { exact: true })).toBeVisible();
    await expect.element(editor).not.toBeInTheDocument();
    await expect
      .element(log.getByText("invoices_account_status_due_idx"))
      .not.toBeInTheDocument();
    await expect.element(log.getByText("summary.md")).toBeVisible();
    const footer = log
      .element()
      .querySelector(
        '[data-role="user"]:last-of-type [data-slot="message-footer"]'
      );
    expect(footer?.getBoundingClientRect().height).toBeGreaterThan(0);
    await page.screenshot({ path: "__screenshots__/edit-submitting.png" });
    release.resolve(null);

    await expect
      .element(log.getByRole("alert"), { timeout: 6000 })
      .toHaveTextContent("We couldn’t check your credits.");
    expect(bodies).toEqual([
      JSON.stringify(operation),
      JSON.stringify(operation),
    ]);
    expect(page.getByText(draft, { exact: true }).elements()).toEqual([
      editor.element(),
    ]);
    await page.screenshot({ path: "__screenshots__/inline-edit-recovery.png" });
    await captureVariants("inline-edit-recovery");
  } finally {
    release.resolve(null);
    mock.mockRestore();
  }
});

test("a rejected recovered edit reopens the inline editor with its draft", async () => {
  const source = Object.values(invoicesTranscripts)[0].find(
    (message) => message.role === "user"
  );
  if (!source) {
    throw new Error("Missing source message for edit recovery");
  }
  const draft = "Replacement awaiting recovery";
  prepareCreation(
    sessionStorage,
    session.user.id,
    draft,
    invoicesConversation.initialModelId ?? undefined,
    {
      branchId: invoicesConversation.id,
      fork: { branchId: invoicesConversation.id, beforeMessageId: source.id },
      forkKind: "edit",
    }
  );
  await renderRoute(conversation, request);
  const fetcher = globalThis.fetch;
  const mock = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input, init) =>
      input === "/api/agent-conversations"
        ? Response.json(
            {
              creationRejected: true,
              error: "The selected model is unavailable.",
            },
            { status: 400 }
          )
        : await fetcher(input, init)
    );
  try {
    await page.getByRole("button", { name: "Retry version" }).click();
    const editor = page
      .getByRole("log")
      .getByRole("textbox", { name: "Message" });
    await expect.element(editor).toHaveValue(draft);
    await expect.element(editor).not.toHaveProperty("readOnly", true);
    await expect
      .element(
        page.getByText("The selected model is unavailable.", { exact: true })
      )
      .toBeVisible();
    await takeSnapshot("conversation-rejected-edit-draft");
  } finally {
    mock.mockRestore();
  }
});

test("shared conversation does not grant another account workspace access", async () => {
  await renderRoute(shared, {
    ...signedIn,
    path: `/share/${invoicesConversation.id}`,
    server: {
      conversations: history,
      transcript: { ...invoicesShared, ownerId: "another-owner" },
    },
  });
  await expect
    .element(
      page.getByText(
        "Shared conversations are read-only. Workspace access is private to the owner."
      )
    )
    .toBeVisible();
  await expect
    .element(page.getByRole("region", { name: "Save shared conversation" }))
    .not.toBeInTheDocument();
});

test("deleting one branch preserves the shared workspace", async () => {
  await renderRoute(conversation, request);
  await page
    .getByRole("button", { name: `Chat menu: ${invoicesConversation.title}` })
    .click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect
    .element(page.getByRole("heading", { name: "Delete this conversation?" }))
    .toBeVisible();
  await expect
    .element(
      page.getByText(
        "Other branches keep their history and shared workspace.",
        { exact: false }
      )
    )
    .toBeVisible();
});

test("nested comparisons retain response cards on both user messages", async () => {
  const preferenceWrites = vi.fn();
  const preferenceSaved = Promise.withResolvers<null>();
  const { fetch } = globalThis;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (input === "/api/chat-model") {
      preferenceWrites(init?.body);
      await preferenceSaved.promise;
      return Response.json({ success: true });
    }
    return await fetch(input, init);
  });
  const [original] = Object.values(invoicesTranscripts);
  const rootPrompt = "Which invoice index should I add?";
  const transcript = original.map((message) => ({
    ...message,
    parts: [
      {
        state: "done" as const,
        text:
          message.role === "user" ? rootPrompt : "Index account and status.",
        type: "text" as const,
      },
    ],
  }));
  const [source] = invoicesTrpc["eve.branches"].branches;
  const rootGroup = "11111111-1111-4111-8111-111111111111";
  const nestedGroup = "22222222-2222-4222-8222-222222222222";
  const rootAlternate = "33333333-3333-4333-8333-333333333333";
  const nestedId = "44444444-4444-4444-8444-444444444444";
  const nestedAlternate = "55555555-5555-4555-8555-555555555555";
  const modelId = source.initialModelId ?? "google/gemini-2.5-flash-lite";
  const candidates = (...ids: string[]) =>
    ids.map((operationId) => ({ operationId, modelId }));
  const root = {
    ...source,
    firstMessage: rootPrompt,
  };
  const nested = {
    ...source,
    firstMessage: "Can I make that index smaller?",
    id: nestedId,
    operationId: nestedId,
    sessionId: "nested-primary",
    parentBranchId: root.id,
    forkKind: "comparison" as const,
    createdAt: new Date("2027-01-01"),
  };
  const nestedTranscript = [
    ...transcript.map((message, index) => ({
      ...message,
      id: `import:imported:${index}`,
      metadata: { imported: true as const, historyId: String(index) },
    })),
    {
      id: "nested-prompt",
      parts: [{ state: "done", text: nested.firstMessage, type: "text" }],
      role: "user",
    },
    {
      id: "turn_0:assistant",
      parts: [
        {
          state: "done",
          text: "Index only open invoices.",
          type: "text",
        },
      ],
      role: "assistant",
    },
  ] satisfies (typeof transcript)[number][];
  await renderRoute(conversation, {
    ...request,
    server: {
      ...request.server,
      conversation: { ...invoicesConversation, ...nested },
    },
    transcripts: {
      [root.sessionId]: transcript,
      "root-alternate": transcript,
      [nested.sessionId]: nestedTranscript,
      "nested-alternate": nestedTranscript,
    },
    trpc: {
      ...invoicesTrpc,
      "eve.branches": {
        ...invoicesTrpc["eve.branches"],
        promptGroups: [
          {
            id: rootGroup,
            operationIds: [source.operationId, rootAlternate],
            details: {
              kind: "parallel-responses",
              // Legacy groups retain their ordered operations and each branch's initial model.
              candidates: null,
            },
          },
          {
            id: nestedGroup,
            operationIds: [nestedId, nestedAlternate],
            details: {
              kind: "parallel-responses",
              candidates: candidates(nestedId, nestedAlternate),
            },
          },
        ],
        branches: [
          nested,
          {
            ...nested,
            id: nestedAlternate,
            operationId: nestedAlternate,
            sessionId: "nested-alternate",
          },
          root,
          {
            ...root,
            id: rootAlternate,
            operationId: rootAlternate,
            sessionId: "root-alternate",
            initialModelId: "anthropic/claude-sonnet-4",
          },
        ],
      },
    },
  });
  const log = page.getByRole("log");
  await expect
    .element(log.getByText(nested.firstMessage, { exact: true }))
    .toBeVisible();
  const responseCards = log.getByRole("button", {
    name: /(?:Selected|Task completed|Open response)/u,
  });
  await expect.poll(() => responseCards.all().length).toBe(4);
  const picker = page.getByTestId("model-selector");
  await picker.click();
  await page.getByRole("switch", { name: "Use Multiple Models" }).click();
  await page.getByRole("button", { name: /^1× /u }).click();
  await page.getByRole("menuitem", { name: "2x", exact: true }).click();
  await userEvent.keyboard("{Escape}");
  const sibling = log
    .element()
    .querySelector<HTMLButtonElement>('button[aria-pressed="false"]');
  if (!sibling) {
    throw new Error("Missing sibling response");
  }
  expect(preferenceWrites).toHaveBeenLastCalledWith(
    JSON.stringify({ model: modelId })
  );
  preferenceWrites.mockClear();
  await userEvent.click(sibling);
  await expect
    .element(log.getByText(nested.firstMessage, { exact: true }))
    .not.toBeInTheDocument();
  await picker.click();
  await expect
    .element(page.getByRole("switch", { name: "Use Multiple Models" }))
    .not.toBeChecked();
  await expect.element(picker).toHaveTextContent("Claude Sonnet 4");
  expect(preferenceWrites).not.toHaveBeenCalled();
  preferenceSaved.resolve(null);
  await page.getByRole("option", { name: "GPT-5 nano", exact: true }).click();
  await expect.element(picker).toHaveTextContent("GPT-5 nano");
  expect(preferenceWrites).toHaveBeenCalledExactlyOnceWith(
    JSON.stringify({ model: "openai/gpt-5-nano" })
  );
  await log.getByRole("button", { name: /Gemini 2.5 Flash Lite/u }).click();
  await expect
    .element(log.getByText(nested.firstMessage, { exact: true }))
    .toBeVisible();
  await expect.poll(() => responseCards.all().length).toBe(4);
  expect(preferenceWrites).toHaveBeenCalledTimes(1);
});

test.each(["waiting", "lost reply", "rejected"])(
  "comparison workspace progress: %s",
  async (state) => {
    const groupId = "a1111111-2222-4333-8444-555555555555";
    const waitingId = "b1111111-2222-4333-8444-555555555555";
    const modelId = invoicesConversation.initialModelId ?? "openai/gpt-5-mini";
    const saved = prepareSelectedCreation(
      sessionStorage,
      session.user.id,
      invoicesConversation.firstMessage,
      [modelId, modelId]
    );
    const reason = "The selected model is unavailable.";
    const result = {
      id: groupId,
      candidates: [
        {
          state: "bound" as const,
          modelId,
          operationId: invoicesConversation.operationId,
          branchId: invoicesConversation.id,
          sessionId: invoicesConversation.sessionId ?? "",
        },
        state === "rejected"
          ? {
              state: "rejected" as const,
              modelId,
              operationId: waitingId,
              error: reason,
            }
          : { state: "waiting" as const, modelId, operationId: waitingId },
      ],
    };
    if (!("modelIds" in saved)) {
      throw new Error("Expected a comparison");
    }
    retainResponseGroupDraft(sessionStorage, session.user.id, saved, result);
    const originalFetch = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      if (
        (input instanceof Request ? input.url : input.toString()).includes(
          "/api/trpc/parallelResponses.submit"
        )
      ) {
        if (state === "lost reply") {
          throw new Error(
            "Comparison progress is unconfirmed. Retry the saved request."
          );
        }
        return Response.json({ result: { data: { json: result } } });
      }
      return await originalFetch(input, init);
    });
    await renderRoute(conversation, {
      ...request,
      transcripts: Object.fromEntries(
        Object.entries(invoicesTranscripts).map(([id, messages]) => [
          id,
          messages.map((message) =>
            message.role === "assistant"
              ? {
                  ...message,
                  parts: [
                    {
                      type: "text",
                      text: "The first model finished. The next response waits for this workspace.",
                    },
                  ],
                }
              : message
          ),
        ])
      ),
      trpc: {
        ...invoicesTrpc,
        "eve.branches": {
          ...invoicesTrpc["eve.branches"],
          promptGroups: [
            {
              id: groupId,
              operationIds: [invoicesConversation.operationId],
              details: {
                kind: "parallel-responses",
                candidates: result.candidates.map((candidate) => ({
                  modelId: candidate.modelId,
                  operationId: candidate.operationId,
                  rejection:
                    candidate.state === "rejected"
                      ? { error: candidate.error }
                      : undefined,
                })),
              },
            },
          ],
        },
      },
    });
    if (state === "rejected") {
      const card = page.getByRole("button", {
        name: /Failed/u,
      });
      await card.click();
      await expect
        .element(page.getByText(reason, { exact: true }))
        .toBeVisible();
      await expect
        .element(page.getByRole("button", { name: "Retry response" }))
        .toBeEnabled();
    } else if (state === "lost reply") {
      await expect
        .element(page.getByRole("alert"))
        .toHaveTextContent("Couldn’t load the reply.");
      await expect
        .element(page.getByText(/Comparison progress is unconfirmed/u))
        .not.toBeInTheDocument();
      await expect
        .element(page.getByRole("button", { name: "Retry response" }))
        .toBeVisible();
    } else {
      await expect
        .element(page.getByText("Waiting for the workspace…"))
        .toBeVisible();
    }
  }
);

test("project assignment dialog from the chat menu", async () => {
  await renderRoute(conversation, {
    ...request,
    trpc: { ...invoicesTrpc, "project.forChat": launchProject },
  });
  await page
    .getByRole("button", { name: `Chat menu: ${invoicesConversation.title}` })
    .click();
  await page.getByRole("menuitem", { name: "Move to project" }).click();
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await expect
    .element(page.getByRole("combobox", { name: "Project", exact: true }))
    .toHaveValue(launchProject.id);
});

test("conversation with saved private feedback", async () => {
  await renderRoute(conversation, {
    ...request,
    trpc: {
      ...invoicesTrpc,
      "feedback.votes": [{ messageId: "msg-assistant-1", isUpvoted: true }],
    },
  });
  await expect
    .element(page.getByTestId("message-upvote"))
    .toHaveAttribute("aria-pressed", "true");
  await expect
    .element(page.getByTestId("message-upvote"))
    .toHaveAttribute("aria-disabled", "true");
  await expect.element(page.getByTestId("message-downvote")).toBeEnabled();
  await expect
    .element(page.getByRole("button", { name: "Downvote Response" }))
    .toHaveAttribute("aria-pressed", "false");
});

test("conversation with persisted follow-up suggestions", async () => {
  await renderRoute(conversation, {
    ...request,
    events: invoicesFollowupEvents,
    trpc: invoicesFollowupTrpc,
  });
  await expect
    .element(
      page.getByRole("button", { name: "How do I measure the improvement?" })
    )
    .toBeVisible();
  await expect
    .element(page.getByRole("group", { name: "Related questions" }))
    .toBeVisible();
  await page.viewport(390, 844);
  const row = page
    .getByRole("button", { name: "How do I measure the improvement?" })
    .element().parentElement;
  if (!row) {
    throw new Error("Missing follow-up row");
  }
  expect(getComputedStyle(row).scrollbarWidth).toBe("none");
  expect(row.scrollWidth).toBeGreaterThan(row.clientWidth);
  row.scrollLeft = row.scrollWidth;
  expect(row.scrollLeft).toBeGreaterThan(0);
  row.scrollLeft = 0;
});

test("idle conversation refresh keeps the completed reply controls visible", async () => {
  const refresh = Promise.withResolvers<null>();
  await renderRoute(conversation, {
    ...request,
    events: invoicesFollowupEvents,
    trpc: invoicesFollowupTrpc,
  });
  const edit = page.getByRole("button", { name: "Edit message" }).first();
  const feedback = page.getByTestId("message-upvote");
  const related = page.getByRole("group", { name: "Related questions" });
  const composer = page.getByRole("textbox", { name: "Message" });
  const send = page.getByRole("button", { name: "Send", exact: true });
  await expect.element(related).toBeVisible();
  await expect.element(edit).toBeEnabled();
  await userEvent.fill(composer, "Could you explain partial indexes?");
  await expect.element(send).toBeEnabled();

  try {
    route.agentResume = async () => {
      await refresh.promise;
    };
    window.dispatchEvent(new Event("focus"));
    await expect.element(edit).toHaveAttribute("aria-disabled", "true");
    await expect.element(feedback).toBeVisible();
    await expect.element(related).toBeVisible();
    await expect.element(send).toBeDisabled();
    await expect
      .element(composer)
      .toHaveValue("Could you explain partial indexes?");
    await captureVariants("refreshing");
  } finally {
    refresh.resolve(null);
  }
  await expect.element(send).toBeEnabled();
});

test.each(["desktop", "mobile"] as const)(
  "search plugin finds conversation text from the sidebar header (%s)",
  async (viewport) => {
    await renderRoute(conversation, {
      ...request,
      trpc: invoicesSearchTrpc,
      viewports: [viewport],
    });
    if (viewport === "mobile") {
      await page.viewport(390, 844);
      await expect
        .element(page.getByRole("button", { name: /Search chats/u }))
        .not.toBeInTheDocument();
      await userEvent.click(
        page.getByRole("button", { name: "Toggle Sidebar", exact: true })
      );
    }
    await userEvent.click(page.getByRole("button", { name: /Search chats/u }));
    await userEvent.fill(page.getByRole("combobox"), "invoice");
    await expect
      .element(
        page.getByText("Add an index to speed up your", { exact: false })
      )
      .toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Close search" }));
    await expect
      .element(page.getByRole("button", { name: /Search chats/u }))
      .toHaveFocus();
    await userEvent.click(page.getByRole("button", { name: /Search chats/u }));
    await userEvent.fill(page.getByRole("combobox"), "invoice");
    await expect
      .element(
        page.getByText("Add an index to speed up your", { exact: false })
      )
      .toBeVisible();
    // Restore focus after keyboard dismissal for every base.
    await userEvent.keyboard("{Escape}");
    await expect
      .element(page.getByRole("button", { name: /Search chats/u }))
      .toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await userEvent.fill(page.getByRole("combobox"), "invoice");
    await expect
      .element(
        page.getByText("Add an index to speed up your", { exact: false })
      )
      .toBeVisible();
    if (viewport === "mobile") {
      await userEvent.keyboard("{Escape}");
      await expect
        .element(page.getByRole("button", { name: /Search chats/u }))
        .toHaveFocus();
      await userEvent.click(
        page.getByRole("button", { name: /Search chats/u })
      );
      await userEvent.fill(page.getByRole("combobox"), "invoice");
      await expect
        .element(
          page.getByText("Add an index to speed up your", { exact: false })
        )
        .toBeVisible();
      // A nested dialog needs a backdrop above the sheet, not only behind it.
      await expect
        .poll(() => {
          const backdrop = document.querySelector(
            '[data-slot="dialog-overlay"], [data-slot="dialog-backdrop"]'
          );
          const bounds = backdrop?.getBoundingClientRect();
          return (
            bounds && {
              left: bounds.left,
              top: bounds.top,
              width: bounds.width,
              height: bounds.height,
            }
          );
        })
        .toEqual({
          left: 0,
          top: 0,
          width: window.innerWidth,
          height: window.innerHeight,
        });
    }
    await page.screenshot({
      path: `__screenshots__/search-sidebar-${viewport}.png`,
    });
  }
);

test.each(["desktop", "mobile"] as const)(
  "sharing dialog from the chat menu (%s)",
  async (viewport) => {
    await renderRoute(conversation, {
      ...request,
      viewports: [viewport],
      trpc: {
        ...invoicesTrpc,
        "sharing.get": { id: invoicesConversation.id, visibility: "private" },
        "sharing.setVisibility": { id: invoicesConversation.id },
      },
    });
    if (viewport === "mobile") {
      await page.viewport(390, 844);
    }
    await page
      .getByRole("button", { name: `Chat menu: ${invoicesConversation.title}` })
      .click();
    await page.getByRole("menuitem", { name: "Share", exact: true }).click();
    await expect.element(page.getByRole("dialog")).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Share Chat", exact: true }))
      .toBeEnabled();
  }
);

test("completed, failed and cancelled turns refresh the displayed credit balance", async () => {
  await renderRoute(conversation, { ...request, viewports: ["desktop"] });
  await expect.element(page.getByText("8.42", { exact: true })).toBeVisible();
  const { sessionId } = invoicesConversation;
  if (sessionId === null) {
    throw new Error("The fixture needs a session.");
  }
  await expect.poll(() => route.agentEventHandlers.has(sessionId)).toBe(true);
  const onEvent = route.agentEventHandlers.get(sessionId);
  const event = invoicesFollowupEvents[sessionId]?.find(
    (candidate) => candidate.type === "turn.settled"
  );
  if (!onEvent || !event) {
    throw new Error("The runtime must subscribe before completing the turn.");
  }
  const endings = (["completed", "failed", "cancelled"] as const).map(
    (outcome) => ({
      ...event,
      data: { ...event.data, outcome },
    })
  );
  for (const [index, ending] of endings.entries()) {
    const balanceCents = 420 - index;
    route.trpc["credits.getAvailableCredits"] = { balanceCents };
    onEvent(ending);
    // oxlint-disable-next-line no-await-in-loop -- Each terminal event must refresh the mounted balance before emitting the next one; one gallery capture covers the unchanged layout.
    await expect
      .element(page.getByText((balanceCents / 100).toFixed(2), { exact: true }))
      .toBeVisible();
  }
  await expect
    .element(page.getByText("8.42", { exact: true }))
    .not.toBeInTheDocument();
});

test("nested model filters keep the picker open and keyboard selection works", async () => {
  await renderRoute(conversation, request);
  await page.getByTestId("model-selector").click();
  await page.getByRole("button", { name: "Filter models" }).click();
  await page.getByRole("checkbox").first().click();
  await expect
    .element(page.getByText("Clear filters", { exact: true }))
    .toBeVisible();
  await expect.element(page.getByPlaceholder("Search models...")).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect
    .element(page.getByText("Filter by Tools", { exact: true }))
    .not.toBeInTheDocument();
  await expect.element(page.getByPlaceholder("Search models...")).toBeVisible();
  await page.getByRole("button", { name: "Filter models" }).click();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await userEvent.keyboard("{Escape}");
  await page.getByPlaceholder("Search models...").fill("GPT-5 mini");
  await userEvent.keyboard("{ArrowDown}{Enter}");
  await expect
    .element(page.getByPlaceholder("Search models..."))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByTestId("model-selector"))
    .toHaveTextContent("GPT-5 mini");
  await page.getByTestId("model-selector").click();
  await page
    .elementLocator(document.body)
    .screenshot({ path: "__screenshots__/native-model-picker.png" });
});

test("message activity renders reasoning, tool errors and falsy results in the chat route", async () => {
  await renderRoute(conversation, {
    ...request,
    transcripts: {
      [invoicesConversation.sessionId ?? ""]: [
        {
          id: "activity-message",
          role: "assistant",
          parts: [
            {
              type: "reasoning",
              text: "Checking the inventory before answering.",
              state: "done",
            },
            {
              type: "tool",
              kind: "tool",
              stepIndex: 0,
              callId: "inventory",
              name: "Inventory lookup",
              label: "Inventory lookup",
              state: "completed",
              input: { sku: "sample" },
              output: 0,
            },
            {
              type: "tool",
              kind: "tool",
              stepIndex: 0,
              callId: "offline",
              name: "Warehouse lookup",
              label: "Warehouse lookup",
              state: "failed",
              input: {},
              error: {
                code: "fixture_error",
                message: "Warehouse unavailable. Try again.",
              },
            },
            {
              type: "text",
              text: "There are no items available in this warehouse.",
            },
          ],
        },
      ],
    },
  });
  await page.getByRole("button", { name: /Worked.*1 of 3 failed/u }).click();
  await page
    .getByRole("button", { name: "Warehouse lookup Error", exact: true })
    .click();
  await expect
    .element(
      page.getByRole("alert").filter({ hasText: "Warehouse unavailable" })
    )
    .toBeVisible();
  await expect
    .element(page.getByTestId("message-reasoning-toggle"))
    .toHaveAttribute("aria-expanded", "false");
  await page.getByTestId("message-reasoning-toggle").click();
  await expect
    .element(page.getByTestId("message-reasoning"))
    .toHaveTextContent("Checking the inventory before answering.");
});

const paletteCheck = {
  type: "tool",
  kind: "tool",
  stepIndex: 0,
  callId: "utility-call",
  name: "fixtureUtility",
  label: "Palette check",
  state: "completed",
  input: {},
  output: {
    kind: "chatjs.tool-result",
    status: "success",
    version: 1,
    output: { status: "Palette checked." },
  },
} as const;

test.each(["running", "completed"] as const)(
  "generated images stay visible with collapsed activity when %s",
  async (state) => {
    await renderRoute(conversation, {
      ...request,
      transcripts: {
        [invoicesConversation.sessionId ?? ""]: [
          {
            id: "svg-request",
            role: "user",
            parts: [{ type: "text", text: "Draw two variations of a circle." }],
          },
          {
            id: "svg-answer",
            role: "assistant",
            parts: [
              {
                type: "reasoning",
                text: "Use the reference to choose the palette.",
                state: "done",
              },
              {
                type: "tool",
                kind: "tool",
                stepIndex: 0,
                callId: "reference-read",
                label: "Read reference",
                name: "read_file",
                state: "completed",
                input: { path: "reference.png" },
                output: "Reference loaded.",
              },
              { ...paletteCheck, state },
              {
                type: "tool",
                kind: "tool",
                stepIndex: 1,
                callId: "svg-call",
                label: "Generate SVGs",
                name: "fixtureSvg",
                state,
                input: {},
                output: {
                  kind: "chatjs.tool-result",
                  status: "success",
                  version: 1,
                  output: {
                    variations: [{ color: "#0d9488" }, { color: "#fb923c" }],
                  },
                },
              },
            ],
          },
        ],
      },
    });
    const activity = page.getByRole("button", {
      name: state === "running" ? "Working 3 steps" : "Worked 3 steps",
    });
    if (state === "completed") {
      await expect.element(activity).toHaveAttribute("aria-expanded", "false");
      await activity.click();
    }
    const utility = page.getByText("Palette checked.", { exact: true });
    await expect.element(utility).toBeVisible();
    await activity.click();
    await expect.element(activity).toHaveAttribute("aria-expanded", "false");
    await expect.element(utility).not.toBeInTheDocument();
    const label = state === "running" ? "Draft" : "Finished";
    await expect
      .element(page.getByRole("figure", { name: `${label} variation 1` }))
      .toBeVisible();
    await expect
      .element(page.getByRole("figure", { name: `${label} variation 2` }))
      .toBeVisible();
    await expect
      .element(page.getByText("Reference loaded.", { exact: true }))
      .not.toBeInTheDocument();
  }
);

test("a single activity result still has a collapsible summary", async () => {
  await renderRoute(conversation, {
    ...request,
    transcripts: {
      [invoicesConversation.sessionId ?? ""]: [
        {
          id: "utility-answer",
          role: "assistant",
          parts: [paletteCheck],
        },
      ],
    },
  });
  const activity = page.getByRole("button", { name: "Worked 1 step" });
  const utility = page.getByText("Palette checked.", { exact: true });
  await expect.element(activity).toHaveAttribute("aria-expanded", "false");
  await expect.element(utility).not.toBeInTheDocument();
  await activity.click();
  await expect.element(utility).toBeVisible();
  await activity.click();
  await expect.element(activity).toHaveAttribute("aria-expanded", "false");
});

test("native search connection result uses the generic tool view", async () => {
  await renderRoute(conversation, {
    ...request,
    transcripts: connectionResultTranscripts,
  });
  await expect
    .element(page.getByRole("button", { name: /firecrawl__firecrawl_search/u }))
    .toBeVisible();
  await expect
    .element(page.getByText(/Documentation for the example project/u))
    .toBeVisible();
  await page.screenshot({
    path: "__screenshots__/native-search-connection.png",
  });
  await page.viewport(390, 900);
  await expect.poll(() => window.innerWidth).toBe(390);
  await page.screenshot({
    path: "__screenshots__/native-search-connection-mobile.png",
  });
});

test("native connection sign-in", async () => {
  await renderRoute(conversation, {
    ...request,
    transcripts: signInTranscripts,
  });
  await expect
    .element(page.getByRole("link", { name: "Connect Notion" }))
    .toHaveAttribute("href", "https://example.invalid/notion-consent");
  await expect.element(page.getByText("DEMO-CODE")).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Sign-in unavailable" }))
    .toBeDisabled();
  await page.viewport(390, 900);
  await expect.poll(() => window.innerWidth).toBe(390);
  await page.screenshot({
    path: "__screenshots__/native-connection-mobile.png",
  });
});
