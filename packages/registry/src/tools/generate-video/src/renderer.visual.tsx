import React from "react";
import { Plugins, slot } from "@/chatjs/core/ui/slots";
import { FileViewerActions } from "@/integrations/files/slots";
import { FileViewerActions as VideoViewer } from "../../../plugins/video-viewer/src/files.slots";
import { expect, test } from "vitest";

import { captureChatStory, flush } from "../../_shared/visual";
import { assetDataUri } from "../../_shared/visual-fonts";
import { GenerateVideoRenderer } from "./renderer";

const prompt = "A calm blue sky";

test("generate-video renders every state in the chat", async () => {
  // The fixture is served over http during the vitest run, but that URL is dead
  // when the archive replays on the UI Verify server. Inline the mp4 as a
  // `data:` URI so the bytes travel inside the archive and the player has a real
  // video to paint on replay.
  const videoUrl = await assetDataUri(
    new URL("fixtures/blue.mp4", import.meta.url).href,
    "video/mp4"
  );

  await captureChatStory("generate-video", [
    {
      label: "Preparing the prompt",
      ui: (
        <GenerateVideoRenderer
          isReadonly
          messageId="video-message"
          tool={{
            state: "input-streaming",
            toolCallId: "generate-video-streaming",
          }}
        />
      ),
    },
    {
      label: "Generating (skeleton)",
      ui: (
        <GenerateVideoRenderer
          isReadonly
          messageId="video-message"
          tool={{
            input: { prompt },
            state: "input-available",
            toolCallId: "generate-video-input",
          }}
        />
      ),
    },
    {
      label: "Failed",
      ui: (
        <GenerateVideoRenderer
          isReadonly
          messageId="video-message"
          tool={{
            errorText: "The video provider timed out.",
            input: { prompt },
            state: "output-error",
            toolCallId: "generate-video-error",
          }}
        />
      ),
    },
    {
      label: "Generated without viewer",
      // Wait until the first frame is decodable, then pin to frame 0 so the
      // captured (and replayed) poster is deterministic.
      settle: async (section) => {
        expect(section.querySelector('[aria-label="Open video"]')).toBeNull();
        expect(
          section.querySelector('[aria-label="Download video"]')
        ).not.toBeNull();
        const video = section.querySelector("video");
        if (!video) {
          throw new Error("video player missing");
        }
        await expect.poll(() => video.readyState).toBeGreaterThanOrEqual(2);
        await flush(() => {
          video.pause();
          video.currentTime = 0;
        });
        await expect.poll(() => video.seeking).toBe(false);
      },
      ui: (
        <GenerateVideoRenderer
          isReadonly
          messageId="video-message"
          tool={{
            input: { prompt },
            output: { prompt, videoUrl },
            state: "output-available",
            toolCallId: "generate-video-output",
          }}
        />
      ),
    },
    {
      label: "Generated with optional viewer",
      ui: (
        <Plugins
          plugins={[
            {
              id: "video-viewer",
              slots: [slot(FileViewerActions, VideoViewer)],
            },
          ]}
        >
          <GenerateVideoRenderer
            isReadonly
            messageId="video-message"
            tool={{
              input: { prompt },
              output: { prompt, videoUrl },
              state: "output-available",
              toolCallId: "video-with-viewer",
            }}
          />
        </Plugins>
      ),
      settle: async (section) => {
        expect(
          section.querySelector('[aria-label="Open video"]')
        ).not.toBeNull();
        await expect
          .poll(() => section.querySelector("video")?.readyState)
          .toBeGreaterThanOrEqual(2);
      },
    },
    {
      label: "Video unavailable (download retained)",
      ui: (
        <GenerateVideoRenderer
          isReadonly
          messageId="video-message"
          tool={{
            input: { prompt },
            output: { prompt, videoUrl: "data:video/mp4;base64,Zm9v" },
            state: "output-available",
            toolCallId: "video-unavailable",
          }}
        />
      ),
      settle: async (section) => {
        await expect
          .poll(() => section.textContent)
          .toContain("Video unavailable");
        expect(
          section.querySelector('[aria-label="Download video"]')
        ).not.toBeNull();
      },
    },
  ]);
});
