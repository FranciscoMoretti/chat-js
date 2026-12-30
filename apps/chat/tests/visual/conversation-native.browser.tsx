import React, { act } from "react";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { takeSnapshot } from "@uiverify/vitest";
import { ChatMessageList } from "@/components/chat/chat-message-list";
import { AttachmentList } from "@/components/attachment-list";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  MessageScroller,
  MessageScrollerProvider,
  MessageScrollerViewport,
  MessageScrollerContent,
  MessageScrollerButton,
} from "@/components/ui/message-scroller";
import type { ReadonlyEveMessage } from "@/lib/eve/readonly-message-types";
import { mount, renderRoot, unmount } from "./primitive-mount";
import "./sandbox.css";

vi.mock("@/components/ai-elements/response", () => ({
  Response: ({ children }: { readonly children: string }) => (
    <div style={{ whiteSpace: "pre-line" }}>{children}</div>
  ),
}));

const answer = "A streamed paragraph keeps the answer readable.\n".repeat(12);
const messages: readonly ReadonlyEveMessage[] = Array.from(
  { length: 6 },
  (_, index) => ({
    id: `message-${index}`,
    role: index % 2 === 0 ? "user" : "assistant",
    parts: [
      { type: "text", text: index % 2 === 0 ? `Question ${index}` : answer },
    ],
  })
);
const MessageListFixture = ({
  items,
}: {
  readonly items: readonly ReadonlyEveMessage[];
}) => (
  <TooltipProvider>
    {/* Offscreen rows skip layout (content-visibility: auto) and keep their real height only once painted, which varies; lay every row out. */}
    <style>{`[data-slot="message-scroller-item"] { content-visibility: visible; }`}</style>
    <div style={{ width: 640, height: 420 }}>
      <MessageScrollerProvider autoScroll>
        <MessageScroller>
          <MessageScrollerViewport>
            <MessageScrollerContent className="p-4">
              <ChatMessageList
                disabled={false}
                isReadonly
                messages={items}
                messageKey={(message) => message.metadata?.turnId ?? message.id}
              />
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
      </MessageScrollerProvider>
    </div>
  </TooltipProvider>
);

test.each(Array.from({length:20}, (_,index)=>index))("native transcript follows streaming %i", async (sample) => {
  const fixture = await mount(<MessageListFixture items={messages} />);
  try {
    const viewport = fixture.container.querySelector(
      '[data-slot="message-scroller-viewport"]'
    );
    if (!(viewport instanceof HTMLElement)) {
      throw new TypeError("Missing transcript viewport");
    }
    const atEnd = () =>
      Math.abs(
        viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop
      ) < 3;
    await expect.poll(atEnd).toBe(true);
    const last = messages.at(-1);
    if (!last) {
      throw new Error("Missing final message");
    }
    const stream = [
      ...messages.slice(0, -1),
      { ...last, parts: [{ type: "text" as const, text: answer.repeat(2) }] },
    ];
    await renderRoot(fixture.root, <MessageListFixture items={stream} />);
    await expect.poll(atEnd).toBe(true);
    act(() => {
      viewport.dispatchEvent(
        new WheelEvent("wheel", { deltaY: -300, bubbles: true })
      );
      viewport.scrollTop -= 300;
      viewport.dispatchEvent(new Event("scroll"));
    });
    const readingPosition = viewport.scrollTop;
    const longer = [
      ...messages.slice(0, -1),
      { ...last, parts: [{ type: "text" as const, text: answer.repeat(3) }] },
    ];
    await renderRoot(fixture.root, <MessageListFixture items={longer} />);
    await expect
      .poll(() => Math.abs(viewport.scrollTop - readingPosition))
      .toBeLessThan(3);
    await expect
      .element(page.getByRole("button", { name: "Scroll to end" }))
      .toBeEnabled();
    // The last frames of a smooth scroll can already be inside the three-pixel
    // tolerance. Finish that gesture before simulating the next wheel event.
    let settledAtEnd = false;
    const onScrollEnd = () => {
      settledAtEnd = atEnd();
    };
    viewport.addEventListener("scrollend", onScrollEnd);
    try {
      await act(async () => {
        await page.getByRole("button", { name: "Scroll to end" }).click();
      });
      await expect.poll(() => settledAtEnd && atEnd()).toBe(true);
    } finally {
      viewport.removeEventListener("scrollend", onScrollEnd);
    }

    act(() => {
      viewport.dispatchEvent(
        new WheelEvent("wheel", { deltaY: -1000, bubbles: true })
      );
      viewport.scrollTop = 100;
      viewport.dispatchEvent(new Event("scroll"));
    });
    const existing = fixture.container.querySelector(
      '[data-message-id="message-1"]'
    );
    if (!(existing instanceof HTMLElement)) {
      throw new TypeError("Missing history anchor");
    }
    // Keyboard focus can reach the button while it is sliding back into view.
    // Only the transcript should scroll, never its surrounding frame.
    const button = page.getByRole("button", { name: "Scroll to end" }).element();
    if (!(button instanceof HTMLButtonElement)) {
      throw new TypeError("Missing scroll control");
    }
    const viewportTop = viewport.getBoundingClientRect().top;
    button.focus();
    expect(document.activeElement).toBe(button);
    console.log("FOCUS SHIFT",sample,viewport.getBoundingClientRect().top - viewportTop);
    expect(viewport.getBoundingClientRect().top).toBe(viewportTop);
    const anchorTop = existing.getBoundingClientRect().top;
    await renderRoot(
      fixture.root,
      <MessageListFixture
        items={[
          {
            id: "older",
            role: "assistant",
            parts: [{ type: "text", text: answer }],
          },
          ...longer,
        ]}
      />
    );
    await expect
      .poll(() => Math.abs(existing.getBoundingClientRect().top - anchorTop))
      .toBeLessThan(3);
    expect(fixture.container.contains(existing)).toBe(true);
    // The pointer is still where "Scroll to end" was clicked, and whether the browser
    // has moved its hover from the transcript back onto the button varies; put it there.
    await page.getByRole("button", { name: "Scroll to end" }).hover();
    // The browser's scroll anchoring and the scroller's own correction land a frame
    // and a pixel apart, in either order. Let both land, then settle on the anchor.
    let previous = Number.NaN;
    let unchanged = 0;
    await expect
      .poll(
        () => {
          unchanged = viewport.scrollTop === previous ? unchanged + 1 : 0;
          previous = viewport.scrollTop;
          return unchanged;
        },
        { interval: 50 }
      )
      .toBeGreaterThanOrEqual(3);
    const settledDrift = existing.getBoundingClientRect().top - anchorTop;
    console.log("HISTORY SHIFT", sample,settledDrift);
    expect(Math.abs(settledDrift)).toBeLessThan(3);
    act(() => {
      viewport.scrollTop += settledDrift;
    });
    await expect
      .poll(() => Math.abs(existing.getBoundingClientRect().top - anchorTop))
      .toBeLessThan(1);
    await takeSnapshot(`native-conversation-history-and-streaming-${sample}`);
    await page.elementLocator(fixture.container).screenshot();

    const logical: readonly ReadonlyEveMessage[] = [
      {
        id: "optimistic",
        role: "assistant",
        metadata: { turnId: "stable-turn" },
        parts: [{ type: "text", text: answer }],
      },
    ];
    await renderRoot(fixture.root, <MessageListFixture items={logical} />);
    const stable = fixture.container.querySelector(
      '[data-message-id="stable-turn"]'
    );
    await renderRoot(
      fixture.root,
      <MessageListFixture
        items={[
          {
            id: "persisted",
            role: "assistant",
            metadata: { turnId: "stable-turn" },
            parts: [{ type: "text", text: answer }],
          },
        ]}
      />
    );
    expect(
      fixture.container.querySelector('[data-message-id="stable-turn"]')
    ).toBe(stable);
  } finally {
    await unmount(fixture);
  }
});

test("native attachment states keep keyboard removal separate from preview and open actions", async () => {
  const remove =
    vi.fn<
      (attachment: { name: string; contentType: string; url: string }) => void
    >();
  const fixture = await mount(
    <main className="flex flex-col gap-6 p-6" style={{ width: 600 }}>
      <AttachmentList
        attachments={[
          {
            name: "report.pdf",
            contentType: "application/pdf",
            url: "/report.pdf",
          },
        ]}
        onRemoveAction={remove}
      />
      <AttachmentList
        variant="pill"
        attachments={[
          { name: "notes.txt", contentType: "text/plain", url: "/notes.txt" },
        ]}
        onRemoveAction={remove}
      />
      <AttachmentList attachments={[]} uploadQueue={["uploading.pdf"]} />
      <AttachmentList
        attachments={[
          {
            name: "broken.png",
            contentType: "image/png",
            url: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16'/%3E",
          },
        ]}
      />
    </main>
  );
  try {
    const preview = fixture.container.querySelector('img[alt="broken.png"]');
    if (!(preview instanceof HTMLImageElement)) {
      throw new TypeError("Missing attachment image");
    }
    act(() => {
      preview.dispatchEvent(new Event("error"));
    });
    await expect
      .element(page.getByText("Preview unavailable"))
      .toBeInTheDocument();
    expect(fixture.container.querySelector("button button")).toBeNull();
    expect(
      fixture.container.querySelectorAll('[data-state="uploading"]')
    ).toHaveLength(1);
    expect(
      fixture.container.querySelectorAll('[data-state="uploading"] button')
    ).toHaveLength(0);
    await takeSnapshot("native-attachments-ready-uploading-unavailable");
    await page.elementLocator(fixture.container).screenshot();
    await act(async () => {
      await page
        .getByRole("button", { name: "Remove attachment" })
        .first()
        .click();
    });
    expect(remove).toHaveBeenCalledExactlyOnceWith({
      name: "report.pdf",
      contentType: "application/pdf",
      url: "/report.pdf",
    });
    await act(async () => {
      await page
        .getByRole("button", { name: "notes.txt", exact: true })
        .hover();
    });
    await expect
      .element(page.getByRole("button", { name: "Open", exact: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Download", exact: true }))
      .toBeVisible();
  } finally {
    await unmount(fixture);
  }
});
