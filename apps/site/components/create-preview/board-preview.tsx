"use client";

import { useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import { useCallback, useEffect, useRef, useState } from "react";
import { makeBoardClient } from "@/lib/board/client/transport";
import type { BoardLocation, Navigate } from "@/lib/board/client/location";
import type { BoardExampleRequest } from "./board-plugin-examples";
import {
  agentReply,
  BoardExample,
  exampleList,
  exampleLocation,
} from "./board-plugin-examples";
import { ExternalAgents } from "@/components/board/external-agents";
import { useQueryClient } from "@tanstack/react-query";
import { queryRoot } from "@/components/board/use-board-view";
import { BoardQueryProvider } from "../../../board/providers/board-query-provider";
import { Board } from "@/components/board/board";
import { BoardAgentSettings } from "@/integrations/board/slots";
import { createBoardAgentFixture } from "./board-agent-fixture";
import { boardAgentsPreviewScene } from "./board-project";
import { applications } from "../../../../packages/registry/applications";
import {
  installationSelectionSchema,
  targetPlugins,
} from "../../../../packages/registry/installation";
import { usePreviewDesignSystem } from "./design-system-context";
import { createBoardFixtureTransport } from "./board-fixture-transport";
import fixtures from "./board-preview-fixtures.mts";
import { boardPreviewScenes } from "./board-preview-paths.mts";
import { PreviewAppPlugins } from "./preview-app-plugins";
import { previewClients } from "./board-clients.generated";
import {
  withPreviewTargets,
  usePreviewHighlight,
} from "./board-preview-highlight";

const clients = previewClients.map(withPreviewTargets);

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
  const cache = useQueryClient();
  const [managed, setManaged] = useState(false);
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
  // One in-memory Board per preview, including writes between scene changes.
  // oxlint-disable-next-line react/hook-use-state
  const [{ fixture, board, agents }] = useState(() => {
    // Cancel an older fetch but retain the cached actor. Clearing it would
    // reset the draft provider as if a different user had signed in.
    const refresh = async (key: "me" | "members") => {
      const query = { queryKey: [...queryRoot, key] };
      await cache.cancelQueries(query);
      await cache.invalidateQueries(query);
    };
    const agentFixture = createBoardAgentFixture(() => {
      void refresh("me");
      void refresh("members");
    });
    const transport = createBoardFixtureTransport({
      historySize: scenario === "long-channel" ? 50 : 0,
      readOnly: scenario === "read-only",
      rejectReplies: scenario === "reply-error",
      searchPageSize: scenario === "search-pages" ? 1 : undefined,
      additionalMembers: agentFixture.members,
    });
    return {
      fixture: transport,
      board: makeBoardClient(transport),
      agents: agentFixture,
    };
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
          const hosted =
            selection.data.app.backend !== "postgres" &&
            selection.data.hosting?.target !== "self-hosted";
          setManaged(hosted);
          const enabled = [
            ...selection.data.plugins,
            ...targetPlugins(selection.data),
          ];
          agents.configure(
            hosted,
            scenario !== "without-plugins" &&
              enabled.some(
                (source) =>
                  source === "multi-agent" || source === "@chatjs/multi-agent"
              )
          );
          setPlugins(enabled);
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
  }, [agents, fixture, scenario, visit]);
  const initialLocation =
    boardPreviewScenes[scene] ?? boardPreviewScenes["preview-board-channel"];
  useEffect(() => {
    // The toolbar echoes a requested scene. Keep the specific example open.
    if (scene !== boardAgentsPreviewScene && requestedScene.current !== scene) {
      navigation.current?.(initialLocation);
    }
    requestedScene.current = null;
  }, [initialLocation, scene]);
  const multiAgent =
    scenario !== "without-plugins" &&
    plugins.some(
      (source) => source === "multi-agent" || source === "@chatjs/multi-agent"
    );
  return (
    <PreviewAppPlugins
      clients={clients}
      enabled={scenario === "without-plugins" ? [] : plugins}
    >
      {scene === boardAgentsPreviewScene ? (
        <main className="h-dvh overflow-y-auto">
          <div className="mx-auto max-w-2xl space-y-8 px-5 py-8 sm:py-14">
            <h1 className="text-2xl font-semibold tracking-tight">
              Workspace settings
            </h1>
            {multiAgent && (
              <BoardAgentSettings
                audiences={[
                  { id: "legacy", name: "Team workspace", kind: "workspace" },
                  ...(managed
                    ? []
                    : [{ id: "m-ada", name: "Ada", kind: "person" as const }]),
                ]}
                initial={agents.list()}
                available
                request={agents.request}
              />
            )}
            <ExternalAgents
              key={String(managed)}
              initial={managed ? null : []}
              prefix="workspace"
              request={async (change) =>
                await Promise.resolve(
                  "id" in change
                    ? new Response(null, { status: 204 })
                    : Response.json({
                        token: "preview-only",
                        connection: {
                          id: change.name,
                          name: change.name,
                          path: `workspace/${change.channel}`,
                          tasks: change.tasks,
                        },
                      })
                )
              }
            />
          </div>
        </main>
      ) : (
        <Board
          navigationRef={navigation}
          onOpenSettings={(section) => {
            if (section === "agents") {
              window.parent.postMessage(
                {
                  type: "chatjs:create-select-scene",
                  item: boardAgentsPreviewScene,
                },
                window.location.origin
              );
            }
          }}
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
      )}
      {scene !== boardAgentsPreviewScene && example && (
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

export default function BoardPreview() {
  const [{ item }] = usePreviewDesignSystem();
  const scenario = useSearchParams().get("board-fixture");
  return (
    <BoardQueryProvider key={scenario ?? "normal"}>
      <PreviewBoardContent scenario={scenario} scene={item} />
    </BoardQueryProvider>
  );
}
