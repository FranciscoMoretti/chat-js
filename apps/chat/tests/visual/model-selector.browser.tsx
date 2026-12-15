import { TurnModelPicker } from "../../../../packages/registry/src/plugins/model-picker/src/single-model-picker";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TRPCClientError, createTRPCClient } from "@trpc/client";
import type { OperationResultObserver, TRPCLink } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { takeSnapshot } from "@uiverify/vitest";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import React, { act, useState } from "react";
import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";

import { ParallelResponseModelPicker } from "@/chatjs/plugins/parallel-responses/parallel-response-picker";
import type { AppModelDefinition } from "@/lib/ai/app-models";
import type { SelectedModelValue } from "@/chatjs/core/chat/turn-model-picker";
import type { Session } from "@/lib/auth";
import { ChatModelsProvider } from "@/providers/chat-models-provider";
import { SessionProvider } from "@/providers/session-provider";
import { mount, unmount } from "@/tests/visual/primitive-mount";
import { TRPCProvider } from "@/trpc/react";
import type { AppRouter } from "@/trpc/routers/_app";

import "@/tests/visual/sandbox.css";

vi.mock("@/lib/auth-client", () => ({
  default: {
    useSession: (): {
      readonly data: Session;
      readonly error: null;
      readonly isPending: false;
    } => ({
      data: {
        session: {
          createdAt: new Date("2026-09-25T10:00:00Z"),
          expiresAt: new Date("2026-10-25T10:00:00Z"),
          id: "fixture-session",
          token: "local-fixture-token",
          updatedAt: new Date("2026-09-25T10:00:00Z"),
          userId: "fixture-user",
        },
        user: {
          createdAt: new Date("2026-09-25T10:00:00Z"),
          email: "fixture@example.test",
          emailVerified: true,
          id: "fixture-user",
          name: "Fixture member",
          updatedAt: new Date("2026-09-25T10:00:00Z"),
        },
      },
      error: null,
      isPending: false,
    }),
  },
}));
const models: AppModelDefinition[] = [
  {
    apiModelId: "openai/gpt-4.1",
    context_window: 128_000,
    description: "Controlled catalog text model",
    id: "openai/gpt-4.1",
    input: { audio: false, image: true, pdf: true, text: true, video: false },
    max_tokens: 4096,
    name: "Fixture Alpha",
    object: "model",
    output: { audio: false, image: false, text: true, video: false },
    owned_by: "openai",
    pricing: { input: "0.1", output: "0.2" },
    reasoning: false,
    toolCall: true,
    type: "language",
  },
  {
    apiModelId: "google/gemini-2.5-flash",
    context_window: 128_000,
    description: "Controlled catalog text model",
    id: "google/gemini-2.5-flash",
    input: { audio: false, image: true, pdf: true, text: true, video: false },
    max_tokens: 4096,
    name: "Fixture Beta",
    object: "model",
    output: { audio: false, image: false, text: true, video: false },
    owned_by: "google",
    pricing: { input: "0.1", output: "0.2" },
    reasoning: false,
    toolCall: true,
    type: "language",
  },
];
const Controller = ({
  initialSelection,
  allowMultiple,
}: {
  readonly initialSelection: SelectedModelValue;
  readonly allowMultiple?: boolean;
}): React.JSX.Element => {
  const Picker =
    allowMultiple === true ? ParallelResponseModelPicker : TurnModelPicker;
  const [selection, setSelection] =
    useState<SelectedModelValue>(initialSelection);
  return (
    <section>
      <output data-testid="selection">{JSON.stringify(selection)}</output>
      <Picker value={selection} onChange={setSelection} />
    </section>
  );
};
const scenarios: {
  readonly name: string;
  readonly initialSelection: SelectedModelValue;
  readonly expectedSelection: string;
}[] = [
  {
    expectedSelection: '"google/gemini-2.5-flash"',
    initialSelection: "openai/gpt-4.1",
    name: "single",
  },
  {
    expectedSelection: '{"openai/gpt-4.1":1,"google/gemini-2.5-flash":1}',
    initialSelection: { "openai/gpt-4.1": 1 },
    name: "multiple",
  },
];
const router = {
  back: vi.fn(),
  bfcacheId: "native-model-fixture",
  forward: vi.fn(),
  prefetch: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
  replace: vi.fn(),
};
const createPreferencesClient = (): {
  readonly client: ReturnType<typeof createTRPCClient<AppRouter>>;
  readonly requests: readonly string[];
} => {
  const requests: string[] = [];
  const client = createTRPCClient<AppRouter>({
    links: [
      (): ReturnType<TRPCLink<AppRouter>> =>
        ({
          op,
        }: {
          readonly op: { readonly path: string };
        }): ReturnType<ReturnType<TRPCLink<AppRouter>>> =>
          observable(
            (
              observer: Readonly<OperationResultObserver<AppRouter, unknown>>
            ): void => {
              requests.push(op.path);
              if (op.path !== "modelPreferences.getModelPreferences") {
                observer.error(
                  TRPCClientError.from(
                    new Error(`Unhandled fixture procedure ${op.path}`)
                  )
                );
                return;
              }
              observer.next({
                result: {
                  data: models.map(
                    (model: { readonly id: AppModelDefinition["id"] }) => ({
                      enabled: true,
                      modelId: model.id,
                    })
                  ),
                },
              });
              observer.complete();
            }
          ),
    ],
  });

  return { client, requests };
};
const mountSelector = async (
  initialSelection: Readonly<SelectedModelValue>,
  allowMultiple?: boolean
): Promise<{
  readonly fixture: Awaited<ReturnType<typeof mount>>;
  readonly queryClient: QueryClient;
  readonly requests: readonly string[];
}> => {
  const { client, requests } = createPreferencesClient();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const fixture = await mount(
    <AppRouterContext.Provider value={router}>
      <QueryClientProvider client={queryClient}>
        <TRPCProvider trpcClient={client} queryClient={queryClient}>
          <SessionProvider>
            <ChatModelsProvider models={models}>
              <Controller
                initialSelection={initialSelection}
                allowMultiple={allowMultiple}
              />
            </ChatModelsProvider>
          </SessionProvider>
        </TRPCProvider>
      </QueryClientProvider>
    </AppRouterContext.Provider>
  );
  return { fixture, queryClient, requests };
};
const selectBeta = async (name: string): Promise<void> => {
  await expect.element(page.getByTestId("model-selector")).toBeVisible();
  await act(async () => {
    await page.getByTestId("model-selector").click();
  });
  await expect
    .element(page.getByRole("option", { name: /Fixture Beta/u }))
    .toBeVisible();
  await takeSnapshot(`model-native-${name}-before`);
  await page.elementLocator(document.body).screenshot();
  await act(async () => {
    await page.getByRole("option", { name: /Fixture Beta/u }).click();
  });
};
for (const scenario of scenarios) {
  test(`native model selection ${scenario.name}`, async () => {
    const { fixture, queryClient, requests } = await mountSelector(
      scenario.initialSelection,
      true
    );
    try {
      await selectBeta(scenario.name);
      await expect
        .poll(() => page.getByTestId("selection").element().textContent)
        .toBe(scenario.expectedSelection);
      expect(requests).toContain("modelPreferences.getModelPreferences");
      await takeSnapshot(`model-native-${scenario.name}-after`);
    } finally {
      await unmount(fixture);
      queryClient.clear();
    }
  });
}

test("model selection defaults to a single model", async () => {
  const { fixture, queryClient } = await mountSelector("openai/gpt-4.1");
  try {
    await page.getByTestId("model-selector").click();
    await expect
      .element(page.getByRole("option", { name: /Fixture Beta/u }))
      .toBeVisible();
    await expect
      .element(page.getByRole("switch", { name: "Use Multiple Models" }))
      .not.toBeInTheDocument();
    await takeSnapshot("model-default-single-selection");
    await page.getByRole("option", { name: /Fixture Beta/u }).click();
    await expect
      .element(page.getByTestId("selection"))
      .toHaveTextContent('"google/gemini-2.5-flash"');
  } finally {
    await unmount(fixture);
    queryClient.clear();
  }
});

vi.mock("@/components/chat/model-preference", () => ({
  useDefaultModel: () => "openai/gpt-4.1",
  useModelChange: () => vi.fn(),
}));
