"use client";

import { useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { makeBoardClient } from "@/components/factory-board/board-client";
import { FactoryBoard } from "@/components/factory-board/factory-board";
import { BoardSearch } from "../../../../packages/registry/src/plugins/board-search/src/board-search";
import { usePreviewDesignSystem } from "./design-system-context";
import { createFactoryFixtureTransport } from "./factory-fixture-transport";
import fixtures from "./factory-preview-fixtures.mts";
import { factoryPreviewScenes } from "./factory-preview-paths.mts";
import { previewSession } from "./preview-plugins";

const PreviewBoardContent = ({
  scenario,
  scene,
}: {
  scenario: string | null;
  scene: string;
}) => {
  const { resolvedTheme, setTheme } = useTheme();
  // One in-memory Board per preview, including writes between scene changes.
  // oxlint-disable-next-line react/hook-use-state
  const [{ fixture, board }] = useState(() => {
    const transport = createFactoryFixtureTransport({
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
    const receive = (event: MessageEvent<{ type?: string }>) => {
      if (
        event.origin === window.location.origin &&
        event.source === window.parent &&
        event.data?.type === "chatjs:create-request-preview-ready"
      ) {
        ready();
      }
    };
    ready();
    window.addEventListener("message", receive);
    return () => {
      window.removeEventListener("message", receive);
      fixture.dispose();
    };
  }, [fixture]);
  return (
    <FactoryBoard
      key={scene}
      fixture={board}
      search={scenario === "without-search" ? undefined : BoardSearch}
      channelPrefix="project-factory/"
      initialLocation={
        factoryPreviewScenes[scene] ??
        factoryPreviewScenes["preview-board-channel"]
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
  );
};

export const FactoryPreview = () => {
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
