"use client";

import { useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { makeBoardClient } from "@/components/board/client";
import { Board } from "@/components/board/board";
import { applications } from "../../../../packages/registry/applications";
import { installationSelectionSchema } from "../../../../packages/registry/installation";
import { usePreviewDesignSystem } from "./design-system-context";
import { createBoardFixtureTransport } from "./board-fixture-transport";
import fixtures from "./board-preview-fixtures.mts";
import { boardPreviewScenes } from "./board-preview-paths.mts";
import { PreviewAppPlugins, previewSession } from "./preview-plugins";

const PreviewBoardContent = ({
  scenario,
  scene,
}: {
  scenario: string | null;
  scene: string;
}) => {
  const { resolvedTheme, setTheme } = useTheme();
  const [plugins, setPlugins] = useState<readonly string[]>(
    applications.board.plugins.defaults
  );
  // One in-memory Board per preview, including writes between scene changes.
  // oxlint-disable-next-line react/hook-use-state
  const [{ fixture, board }] = useState(() => {
    const transport = createBoardFixtureTransport({
      readOnly: scenario === "read-only",
      rejectReplies: scenario === "reply-error",
      searchPageSize: scenario === "search-pages" ? 1 : undefined,
    });
    return { fixture: transport, board: makeBoardClient(transport) };
  });
  useEffect(() => {
    const ready = () => {
      window.parent.postMessage(
        { type: "chatjs:create-preview-ready" },
        window.location.origin
      );
    };
    const receive = (
      event: MessageEvent<{ type?: string; installation?: unknown }>
    ) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== window.parent
      ) {
        return;
      }
      if (event.data?.type === "chatjs:create-request-preview-ready") {
        ready();
      }
      if (event.data?.type === "chatjs:create-installation") {
        const selection = installationSelectionSchema.safeParse(
          event.data.installation
        );
        if (selection.success && selection.data.app?.kind === "board") {
          setPlugins(selection.data.plugins);
        }
      }
    };
    window.addEventListener("message", receive);
    ready();
    return () => {
      window.removeEventListener("message", receive);
      fixture.dispose();
    };
  }, [fixture]);
  return (
    <PreviewAppPlugins
      app="board"
      enabled={
        scenario === "without-search"
          ? plugins.filter((id) => id !== "search" && id !== "@chatjs/search")
          : plugins
      }
    >
      <Board
        key={scene}
        name="Board"
        fixture={board}
        channelPrefix="workspace/"
        initialLocation={
          boardPreviewScenes[scene] ??
          boardPreviewScenes["preview-board-channel"]
        }
        account={{
          user: { ...previewSession.data.user, name: fixtures.identity.name },
          isPending: false,
          theme: resolvedTheme,
          onThemeChange: setTheme,
          onSignIn: () => {
            /* Preview uses the fixture account. */
          },
          onSignOut: () => {
            /* Preview uses the fixture account. */
          },
        }}
      />
    </PreviewAppPlugins>
  );
};

export const BoardPreview = () => {
  const [{ item }] = usePreviewDesignSystem();
  const scenario = useSearchParams().get("board-fixture");
  return (
    <PreviewBoardContent
      key={scenario ?? "normal"}
      scenario={scenario}
      scene={item}
    />
  );
};
