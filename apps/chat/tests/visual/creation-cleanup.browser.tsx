import { addressedOperation } from "@/lib/conversations/creation-storage";
import { takeSnapshot } from "@uiverify/vitest";
import React, { act } from "react";
import type { ComponentProps } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";

import { Plugins, slot } from "@/chatjs/core/ui/slots";
import { MessageResponses } from "@/integrations/chat/slots";
import { MessageResponses as Responses } from "@/chatjs/plugins/parallel-responses/chat.slots";
import type { EveComposer } from "@/components/eve/eve-composer";
import { NewConversation } from "@/components/eve/new-conversation";
import {
  prepareSelectedCreation,
  readCreationFollowUp,
  readCreationRequest,
} from "@/lib/conversations/pending-create";
import { ConversationRecovery } from "@/components/eve/conversation-recovery";
import { CreationRejectedError } from "@/lib/conversations/creation-contract";
import { mount, unmount } from "@/tests/visual/primitive-mount";

import "@/tests/visual/sandbox.css";

const runtime = vi.hoisted(() => ({
  open: vi.fn(),
  resolve: vi.fn(),
  setAttachments: vi.fn(),
}));
afterEach(() => vi.clearAllMocks());
vi.mock("@/lib/conversations/resolve-creation-request", () => ({
  resolveCreationRequest: runtime.resolve,
}));
vi.mock(import("@/components/eve/eve-logical-context"), async (original) => ({
  ...(await original()),
  useEveRuntime: (): typeof runtime.open => runtime.open,
}));
vi.mock("@/components/chat/model-preference", () => ({
  useDefaultModel: (): string => "openai/gpt-4.1",
  useModelChange: (): ReturnType<typeof vi.fn> => vi.fn(),
}));
vi.mock("@/components/eve/use-eve-attachments", () => ({
  useEveAttachments: (): {
    readonly attachments: never[];
    readonly setAttachments: ReturnType<typeof vi.fn>;
  } => ({ attachments: [], setAttachments: runtime.setAttachments }),
}));
vi.mock("next/navigation", () => ({
  useRouter: (): { readonly refresh: ReturnType<typeof vi.fn> } => ({
    refresh: vi.fn(),
  }),
}));
vi.mock("@/components/eve/eve-composer", () => ({
  EveComposer: ({
    disabled,
    draft,
    onDraftChange,
    onSubmit,
  }: Readonly<
    Pick<
      ComponentProps<typeof EveComposer>,
      "disabled" | "draft" | "onDraftChange" | "onSubmit"
    >
  >): React.JSX.Element => (
    <section>
      <input
        aria-label="Message"
        value={draft}
        onInput={(event: {
          readonly currentTarget: { readonly value: string };
        }) => {
          onDraftChange(event.currentTarget.value);
        }}
      />
      <button
        disabled={disabled}
        type="button"
        onClick={() => {
          onSubmit();
        }}
      >
        Send
      </button>
    </section>
  ),
}));

test("creation shows progress before a deferred request completes", async () => {
  sessionStorage.clear();
  const pending = Promise.withResolvers<never>();
  runtime.resolve.mockReturnValue(pending.promise);
  const fixture = await mount(<NewConversation ownerId="test-owner" />);
  try {
    await act(async () => {
      await page
        .getByRole("textbox", { name: "Message" })
        .fill("Keep this draft");
    });
    await act(async () => {
      await page.getByRole("button", { name: "Send" }).click();
    });
    await expect
      .element(page.getByText("Keep this draft", { exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Send" }))
      .toBeDisabled();
    expect(runtime.resolve).toHaveBeenCalledOnce();
    const operationId =
      addressedOperation(sessionStorage, "test-owner", location.pathname) ?? "";
    await takeSnapshot("creation-pending-request");
    await page.getByRole("main").screenshot();
    await act(async () => {
      await page
        .getByRole("textbox", { name: "Message" })
        .fill("Keep this follow-up");
    });
    await act(async () => {
      pending.reject(new CreationRejectedError("Creation rejected"));
      await expect(pending.promise).rejects.toBeInstanceOf(
        CreationRejectedError
      );
    });
    await expect
      .element(page.getByRole("textbox", { name: "Message" }))
      .toHaveValue("Keep this draft");
    await expect
      .element(page.getByRole("button", { name: "Send" }))
      .toBeEnabled();
    await act(async () => {
      await page
        .getByRole("textbox", { name: "Message" })
        .fill("Edit the rejected request");
    });
    expect(
      readCreationFollowUp(sessionStorage, "test-owner", { operationId })
    ).toBe("Keep this follow-up");
  } finally {
    await act(async () => {
      pending.reject(new CreationRejectedError("Test cleanup"));
      await expect(pending.promise).rejects.toBeInstanceOf(
        CreationRejectedError
      );
    });
    sessionStorage.clear();
    await unmount(fixture);
  }
});

test("creation cleanup warning survives the recovery handoff without resending a rejected request", async () => {
  sessionStorage.clear();
  runtime.resolve.mockRejectedValue(
    new CreationRejectedError("Creation rejected")
  );
  const removal = vi
    .spyOn(Storage.prototype, "removeItem")
    .mockImplementation(() => {
      throw new Error("Storage unavailable");
    });
  const fixture = await mount(
    <NewConversation
      ownerId="test-owner"
      creationInput={{ projectId: "11111111-1111-4111-8111-111111111111" }}
    />
  );
  try {
    await act(async () => {
      await page
        .getByRole("textbox", { name: "Message" })
        .fill("Keep this draft");
    });
    await act(async () => {
      await page.getByRole("button", { name: "Send" }).click();
    });
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent(
        "We couldn’t clear your message. Keep this tab open and try again."
      );
    await expect
      .element(page.getByRole("button", { name: "Clear saved message" }))
      .toBeEnabled();
    await expect
      .element(page.getByRole("button", { name: "Try again" }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Continue without project" }))
      .not.toBeInTheDocument();
    await takeSnapshot("creation-rejected-cleanup");
    await page
      .getByRole("region", { name: "Conversation recovery" })
      .screenshot();
    removal.mockRestore();
    await act(async () => {
      await page.getByRole("button", { name: "Clear saved message" }).click();
    });
    await expect
      .element(page.getByRole("textbox", { name: "Message" }))
      .toHaveValue("Keep this draft");
    expect(runtime.resolve).toHaveBeenCalledOnce();
    expect(runtime.open).not.toHaveBeenCalled();
  } finally {
    removal.mockRestore();
    sessionStorage.clear();
    await unmount(fixture);
  }
});

test("restored parallel creation retries the original request without rebuilding selection", async () => {
  sessionStorage.clear();
  const saved = prepareSelectedCreation(
    sessionStorage,
    "test-owner",
    "Keep both copies of this model",
    ["openai/gpt-4.1", "openai/gpt-4.1"]
  );
  runtime.resolve.mockRejectedValue(new Error("Still unconfirmed"));
  const fixture = await mount(
    <Plugins
      plugins={[
        {
          id: "parallel-responses",
          slots: [slot(MessageResponses, Responses)],
        },
      ]}
    >
      <ConversationRecovery
        firstMessage=""
        ownerId="test-owner"
        operationId={saved.operationId}
        scope={{ operationId: saved.operationId }}
      />
    </Plugins>
  );
  try {
    await expect
      .element(page.getByRole("region", { name: "Conversation recovery" }))
      .toHaveTextContent("Keep both copies of this model");
    expect(runtime.resolve).not.toHaveBeenCalled();
    await act(async () => {
      await page.getByRole("button", { name: "Try again" }).click();
    });
    await expect
      .element(page.getByRole("alert"))
      .toHaveTextContent("We couldn’t confirm delivery.");
    expect(runtime.resolve.mock.calls).toEqual([
      [sessionStorage, "test-owner", saved, { operationId: saved.operationId }],
    ]);
    expect(
      readCreationRequest(sessionStorage, "test-owner", {
        operationId: saved.operationId,
      })
    ).toEqual(saved);
    expect(runtime.open).not.toHaveBeenCalled();
  } finally {
    sessionStorage.clear();
    await unmount(fixture);
  }
});
