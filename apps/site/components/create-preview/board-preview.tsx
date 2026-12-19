"use client";

import { useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useRef, useState } from "react";
import { makeBoardClient } from "@/components/board/client";
import type { BoardLocation, Navigate } from "@/components/board/location";
import type { BoardExampleRequest } from "./board-plugin-examples";
import {
  agentReply,
  BoardExample,
  exampleList,
  exampleLocation,
} from "./board-plugin-examples";
import { Board } from "@/components/board/board";
import { applications } from "../../../../packages/registry/applications";
import { installationSelectionSchema } from "../../../../packages/registry/installation";
import { usePreviewDesignSystem } from "./design-system-context";
import { createBoardFixtureTransport } from "./board-fixture-transport";
import fixtures from "./board-preview-fixtures.mts";
import { slackDelivery } from "../../../board/integrations/slack-delivery";
import { boardPreviewScenes, fixtureThread } from "./board-preview-paths.mts";
import { PreviewAppPlugins } from "./preview-app-plugins";
import { previewClients } from "./board-clients.generated";
import {
  withPreviewTargets,
  usePreviewHighlight,
} from "./board-preview-highlight";

const clients = previewClients.map(withPreviewTargets);

const previewSlack = slackDelivery(
  async ({ channel, thread }) =>
    await Promise.resolve(
      channel === "workspace/docs" &&
        (thread === undefined || thread === fixtureThread)
        ? ["#engineering"]
        : []
    )
);

const sceneFor = (location: BoardLocation) =>
  location.thread === undefined
    ? "preview-board-channel"
    : "preview-board-thread";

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
  const navigation = useRef<Navigate>(null);
  const requestedScene = useRef<string | null>(null);
  const visit = useCallback((location: BoardLocation) => {
    const item = sceneFor(location);
    requestedScene.current = item;
    navigation.current?.(location);
    window.parent.postMessage(
      { type: "chatjs:create-select-scene", item },
      window.location.origin
    );
  }, []);
  const [example, setExample] = useState<
    BoardExampleRequest & { key: number; location?: BoardLocation }
  >();
  const [previousScene, setPreviousScene] = useState(scene);
  if (previousScene !== scene) {
    setPreviousScene(scene);
    if (!example?.location || sceneFor(example.location) !== scene) {
      setExample(undefined);
    }
  }
  usePreviewHighlight(example);
  const [mirror, setMirror] = useState(false);
  // One in-memory Board per preview, including writes between scene changes.
  // oxlint-disable-next-line react/hook-use-state
  const [{ fixture, board }] = useState(() => {
    const transport = createBoardFixtureTransport({
      historySize: scenario === "long-channel" ? 50 : 0,
      readOnly: scenario === "read-only",
      rejectReplies: scenario === "reply-error",
      searchPageSize: scenario === "search-pages" ? 1 : undefined,
    });
    return { fixture: transport, board: makeBoardClient(transport) };
  });
  useEffect(() => {
    let examples: BoardExampleRequest[] = [];
    const showExample = (source: unknown) => {
      const next = examples.find((entry) => entry.source === source);
      if (!next) {
        return;
      }
      // A viewer can close itself. A second request should open it again.
      const to = exampleLocation(next.example, fixture.sampleThread);
      if (to) {
        visit(to);
      }
      setExample((current) => ({
        ...next,
        location: to,
        key: (current?.key ?? 0) + 1,
      }));
    };
    const ready = () => {
      window.parent.postMessage(
        { type: "chatjs:create-preview-ready" },
        window.location.origin
      );
    };
    const receive = (
      event: MessageEvent<{
        type?: string;
        installation?: unknown;
        examples?: unknown;
        source?: unknown;
      }>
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
      if (event.data?.type === "chatjs:create-show-example") {
        showExample(event.data.source);
      }
      if (event.data?.type === "chatjs:create-installation") {
        const selection = installationSelectionSchema.safeParse(
          event.data.installation
        );
        if (selection.success && selection.data.app?.kind === "board") {
          const enabled = selection.data.plugins;
          setPlugins(enabled);
          setMirror(
            selection.data.eve?.includes("integration/board-slack") === true
          );
          const available =
            exampleList.safeParse(event.data.examples).data ?? [];
          examples = available.filter(({ source }) => enabled.includes(source));
          setExample((current) =>
            current && enabled.includes(current.source) ? current : undefined
          );
        }
      }
    };
    window.addEventListener("message", receive);
    ready();
    return () => {
      window.removeEventListener("message", receive);
      fixture.dispose();
    };
  }, [fixture, visit]);
  const initialLocation =
    boardPreviewScenes[scene] ?? boardPreviewScenes["preview-board-channel"];
  useEffect(() => {
    // The toolbar echoes a requested scene. Keep the specific example open.
    if (requestedScene.current !== scene) {
      navigation.current?.(initialLocation);
    }
    requestedScene.current = null;
  }, [initialLocation, scene]);
  return (
    <PreviewAppPlugins
      clients={clients}
      integrations={mirror ? [previewSlack] : []}
      enabled={scenario === "without-plugins" ? [] : plugins}
    >
      <Board
        navigationRef={navigation}
        name="Board"
        fixture={board}
        channelPrefix="workspace/"
        initialLocation={initialLocation}
        account={{
          user: {
            email: "preview@example.invalid",
            name: fixtures.identity.name,
          },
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
      {example && (
        <BoardExample
          key={example.key}
          example={example.example}
          dismiss={() => {
            setExample(undefined);
          }}
          onVisit={() => {
            setExample(undefined);
            visit(agentReply);
          }}
        />
      )}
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
