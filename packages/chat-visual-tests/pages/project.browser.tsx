import { expect, test, vi } from "vitest";
import { page } from "vitest/browser";

import ChatLayout from "@/app/(chat)/layout";
import ProjectPage from "@/app/(chat)/project/[projectId]/page";
import { prepareCreation } from "@/lib/conversations/pending-create";

import {
  chatsIn,
  history,
  launchChats,
  launchProject,
  signedIn,
  signedInTrpc,
  session,
} from "./fixtures";
import { renderRoute } from "./render";
import { TrpcFixtureError, route } from "./route";

const withLaunchChats = {
  ...history,
  items: [...history.items, ...launchChats.items],
};
const project = (
  <ChatLayout>
    <ProjectPage params={Promise.resolve({ projectId: launchProject.id })} />
  </ChatLayout>
);
const request = {
  ...signedIn,
  path: `/project/${launchProject.id}`,
  params: { projectId: launchProject.id },
  server: { conversations: withLaunchChats, project: launchProject },
  trpc: {
    ...signedInTrpc,
    "eve.list": (input: { projectId?: string | null }) =>
      chatsIn(withLaunchChats, input),
    "project.getById": launchProject,
  },
};

test("project with instructions and chats", async () => {
  await renderRoute(project, request);
  await expect
    .element(page.getByText("Press release first draft"))
    .toBeVisible();
  await expect
    .element(page.getByRole("link", { name: "Press release first draft" }))
    .toHaveAttribute(
      "href",
      `/project/${launchProject.id}/chat/${launchChats.items[1].id}`
    );
  await expect.element(page.getByText("✓")).toBeInTheDocument();
  await expect
    .element(
      page.getByRole("link", { name: launchProject.name, exact: true }).first()
    )
    .toHaveAttribute("data-active");
  // Environment overrides used by Create must not remove app management actions.
  await expect
    .element(page.getByRole("button", { name: "New project", exact: true }))
    .toBeVisible();
  await expect
    .element(page.getByText("No chats in this project"))
    .not.toBeInTheDocument();
  const histories = [...route.queryClients].flatMap((client) =>
    client
      .getQueryCache()
      .findAll()
      .filter((query) => {
        const key = JSON.stringify(query.queryKey);
        return key.includes('"eve","list"') && key.includes(launchProject.id);
      })
  );
  expect(histories).toHaveLength(1);
  expect(histories[0]?.getObserversCount()).toBe(1);
});

test("project instructions being edited", async () => {
  await renderRoute(project, request);
  await page.getByRole("button", { name: "Instructions" }).click();
  await expect
    .element(
      page.getByRole("dialog").getByText("Keep answers short", { exact: false })
    )
    .toBeVisible();
});

test.each(["desktop", "mobile"] as const)(
  "project deletion failed (%s)",
  async (viewport) => {
    await renderRoute(project, {
      ...request,
      viewports: [viewport],
      trpc: {
        ...request.trpc,
        "project.remove": new TrpcFixtureError(
          "INTERNAL_SERVER_ERROR",
          "The projects service did not respond."
        ),
      },
    });
    if (viewport === "mobile") {
      await page.viewport(390, 844);
      await page
        .getByRole("button", { name: "Toggle Sidebar", exact: true })
        .click();
    }
    await expect
      .element(
        page
          .getByRole("link", { name: launchProject.name, exact: true })
          .first()
      )
      .toHaveAttribute("data-active");
    const projectRow = page.getByRole("listitem").filter({
      has: page.getByRole("link", { name: launchProject.name, exact: true }),
    });
    await projectRow.getByRole("button", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
    const dialog = page.getByRole("alertdialog");
    await dialog.getByRole("button", { name: "Delete", exact: true }).click();
    await expect
      .element(dialog.getByRole("alert"))
      .toHaveTextContent("Could not delete project. Try again.");
  }
);

test("project before its first chat", async () => {
  const empty = { ...launchProject, instructions: "" };
  await renderRoute(project, {
    ...request,
    server: { conversations: history, project: empty },
    trpc: { ...signedInTrpc, "project.getById": empty },
  });
  await expect
    .element(page.getByRole("textbox", { name: "Message" }))
    .toBeVisible();
  await expect
    .element(page.getByText("Press release first draft"))
    .not.toBeInTheDocument();
  await expect
    .element(page.getByText("No chats in this project"))
    .toBeVisible();
});

test("project restores its pending payload using a storage-only scope", async () => {
  prepareCreation(
    sessionStorage,
    session.user.id,
    "Keep this launch plan",
    undefined,
    { context: { key: `project:${launchProject.id}`, label: "project" } },
    undefined,
    { projectId: launchProject.id }
  );
  await renderRoute(project, request);
  await expect.element(page.getByText("Keep this launch plan")).toBeVisible();
  await expect
    .element(page.getByRole("button", { name: "Retry creation" }))
    .toBeVisible();
});

test("project accepts a follow-up draft during first-turn startup", async () => {
  const { fetch } = globalThis;
  const startup = Promise.withResolvers<Response>();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    if (input === "/api/agent-conversations") {
      return await startup.promise;
    }
    return await fetch(input, init);
  });
  await renderRoute(project, request);
  const composer = page.getByRole("textbox", { name: "Message" });
  const send = page.getByRole("button", { name: "Send", exact: true });
  await composer.fill("Draft the launch plan.");
  await send.click();
  await expect
    .element(page.getByText("Draft the launch plan.", { exact: true }))
    .toBeVisible();
  await composer.fill("Include the dates from the checklist.");
  await expect
    .element(composer)
    .toHaveValue("Include the dates from the checklist.");
  await expect.element(send).toBeDisabled();
});

test("project that could not be refreshed", async () => {
  await renderRoute(project, {
    ...request,
    trpc: {
      ...request.trpc,
      "project.getById": new TrpcFixtureError(
        "INTERNAL_SERVER_ERROR",
        "The projects service did not respond."
      ),
    },
  });
  await expect
    .element(page.getByText("Press release first draft"))
    .toBeVisible();
  // The server's copy stays fresh for a minute; the banner shows when a later refresh fails.
  await Promise.all(
    [...route.queryClients].map(async (client) => {
      await client.invalidateQueries({ queryKey: [["project", "getById"]] });
    })
  );
  await expect
    .element(page.getByText("Could not refresh this project."))
    .toBeVisible();
});

test("project the account cannot open", async () => {
  await renderRoute(project, {
    ...request,
    server: { conversations: history },
  });
  await expect.element(page.getByText("Project unavailable")).toBeVisible();
  await expect
    .element(page.getByText(/your account may not have access/u))
    .toBeVisible();
  await expect
    .element(page.getByRole("link", { name: "Back to chats" }))
    .toHaveAttribute("href", "/");
});

test.each(["desktop", "mobile"] as const)(
  "project chat shares through installed actions (%s)",
  async (viewport) => {
    await renderRoute(project, {
      ...request,
      viewports: [viewport],
      trpc: {
        ...request.trpc,
        "sharing.get": (input: { id: string }) => {
          expect(
            launchChats.items.some((item) => item.branchId === input.id)
          ).toBe(true);
          return { id: input.id, visibility: "public" };
        },
      },
    });
    if (viewport === "mobile") {
      await page.viewport(390, 844);
    }
    await page
      .getByRole("button", { name: "More", exact: true })
      .last()
      .click();
    await page.getByRole("menuitem", { name: "Share", exact: true }).click();
    await expect
      .element(page.getByRole("button", { name: "Make Private", exact: true }))
      .toBeEnabled();
  }
);
