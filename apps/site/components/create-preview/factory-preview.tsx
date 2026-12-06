"use client";

import { useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { FactoryBoard } from "@/components/factory-board/factory-board";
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
  const [fixture] = useState(() =>
    createFactoryFixtureTransport({
      readOnly: scenario === "read-only",
      rejectReplies: scenario === "reply-error",
    })
  );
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
      fixture={fixture}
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
