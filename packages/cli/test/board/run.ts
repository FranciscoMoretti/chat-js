import path from "node:path";
import { run } from "../run-command";
import { verifyEditing } from "./editing";
import { verifyChannels } from "./channels";
import { verifyInbox } from "./inbox";
import { verifyGeneration } from "./generation";
import { verifyBoardLimits, verifyRevokedUpload } from "./limits";
import { verifyFeedback } from "./feedback";
import { verifyTasks } from "./tasks";
import { verifyWorkspace } from "./workspace";
import { verifyDurableWorker } from "./production";
import { publish, findAttachments } from "./plugins";
import { chromium, expect } from "playwright/test";
import postgres from "postgres";
import { exerciseBoard } from "../../../../apps/site/tests/board-journey.mts";
import { withBoard } from "./runtime";
import { workerScenario } from "./worker";
import { model, questions } from "./model";
import { seed, signIn } from "./seed";

const selfHosted = process.argv.includes("--postgres");
const scenario = workerScenario();
const calls = { title: 0, suggestions: 0 };
let revokeDuringGeneration: (() => Promise<void>) | undefined;
const gateway = model({
  record: async (kind) => {
    calls[kind] += 1;
    if (kind === "suggestions") {
      await revokeDuringGeneration?.();
    }
  },
  intercept: scenario.intercept,
  script: scenario.script,
});
try {
  await withBoard(
    async (board) => {
      const origin = `http://127.0.0.1:${board.env.WORKER_PORT}/eve/v1`;
      const post = async (route: string, token: string | undefined) =>
        await fetch(`${origin}/${route}`, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
          },
          body: "{}",
        });
      await expect(
        post("session", board.env.BOARD_WORKER_SECRET)
      ).resolves.toMatchObject({ status: 401 });
      for (const operation of ["send", "status", "cancel"]) {
        // oxlint-disable-next-line eslint/no-await-in-loop -- Check each route against the wrong service identity.
        const denied = await post(
          `board-threads/${operation}`,
          board.env.BOARD_SECRET
        );
        expect(denied.status).toBe(401);
      }
      const databaseUrl = board.env.DATABASE_URL;
      if (databaseUrl === undefined || databaseUrl === "") {
        throw new Error("Missing isolated database");
      }
      const browser = await chromium.launch();
      const db = postgres(databaseUrl);
      const failures: string[] = [];
      const navigationErrors: string[] = [];
      try {
        // Playwright's request client under Bun can stall after receiving
        // gzip response headers. Check the same payloads without compression.
        const pageOptions = {
          baseURL: board.url,
          extraHTTPHeaders: { "Accept-Encoding": "identity" },
          viewport: { width: 1440, height: 920 },
        };
        const ownerContext = await browser.newContext(pageOptions);
        const page = await ownerContext.newPage();
        const member = await browser.newPage(pageOptions);
        const observe = (tab: typeof page) => {
          tab.setDefaultTimeout(15_000);
          // The first page after each restart includes Next's cold compilation.
          tab.setDefaultNavigationTimeout(60_000);
          tab.on("pageerror", ({ message }) => failures.push(message));
          tab.on("console", (message) => {
            if (message.type() === "error") {
              navigationErrors.push(`${tab.url()} ${message.text()}`);
            }
          });
          tab.on("requestfailed", (request) => {
            if (["document", "script"].includes(request.resourceType())) {
              navigationErrors.push(
                `${request.failure()?.errorText} ${request.url()}`
              );
            }
          });
          tab.on("response", (response) => {
            if (response.status() >= 500) {
              failures.push(`${response.status()} ${response.url()}`);
            }
            if (
              response.status() >= 400 &&
              ["document", "script"].includes(response.request().resourceType())
            ) {
              navigationErrors.push(`${response.status()} ${response.url()}`);
            }
          });
        };
        for (const tab of [page, member]) {
          observe(tab);
        }
        ownerContext.on("page", observe);
        await seed(page.request, board);
        console.log("seed complete");
        // Give the first real development session a verified invited account in the
        // throwaway database. A second login now creates a separate owner session.
        await member.goto("/api/dev-login");
        await expect(member).toHaveURL(`${board.url}/board`);
        const rows =
          await db`update "user" set email='member@example.com', name='Team Member' where email='dev@localhost' returning id`;
        expect(rows).toHaveLength(1);
        const identity = await signIn(page, board.url);
        const icon = page.locator('[data-slot="sidebar-header"] img');
        await expect(icon).toBeVisible();
        const appIcon = await page.request.get("/icon.svg");
        expect(appIcon.ok()).toBe(true);
        const displayedIcon = await icon.evaluate(
          async (image: HTMLImageElement) => {
            await image.decode();
            const response = await fetch(image.currentSrc);
            return await response.text();
          }
        );
        expect(displayedIcon).toBe(await appIcon.text());
        const shareUrl = await page
          .locator('meta[property="og:url"]')
          .getAttribute("content");
        expect(URL.parse(shareUrl ?? "")?.origin).toBe(board.url);
        const me = `${board.url}/api/workspace/board/me`;
        const headers = { "x-chatjs-board": "1" };
        const memberResponse = await member.request.get(me, { headers });
        expect(memberResponse.ok()).toBe(true);
        const memberAccount: unknown = await memberResponse.json();
        expect(memberAccount).toMatchObject({ actor: expect.any(String) });
        expect(memberAccount).not.toMatchObject({ actor: identity.actor });
        const directory = await page.request.get(
          "/api/workspace/board/members",
          {
            headers,
          }
        );
        expect(directory.status()).toBe(200);
        expect(await directory.json()).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ actor: identity.actor, kind: "person" }),
            expect.objectContaining({
              name: "Team Member",
              handle: "dev-user",
              kind: "person",
            }),
            expect.objectContaining({ handle: "agent", kind: "agent" }),
          ])
        );
        await member.goto("/board/c/workspace/docs");
        const article = member.getByRole("article").filter({
          has: member.getByText("Publishing guide", { exact: true }),
        });
        await article
          .getByRole("button", { name: "Reply", exact: true })
          .click();
        const thread = member.getByRole("region", {
          name: "Thread",
          exact: true,
        });
        await thread
          .getByRole("textbox", { name: "Reply", exact: true })
          .fill("Member feedback");
        await thread.getByRole("button", { name: "Send", exact: true }).click();
        await expect(
          page.getByRole("button", { name: "1 reply", exact: true })
        ).toBeVisible();
        await expect(
          thread.getByText("Member feedback", { exact: true })
        ).toHaveCount(1);
        const ownerPost = member
          .getByRole("article")
          .filter({ hasText: "Attributed by the server" });
        await expect(ownerPost).toHaveCount(1);
        await expect(
          ownerPost.getByRole("button", { name: "Edit message" })
        ).toHaveCount(0);
        const captures = process.env.BOARD_CAPTURE_DIR;
        if (captures !== undefined && captures !== "") {
          await page.screenshot({ path: `${captures}/live-reply.png` });
        }
        console.log("Member replies reached the owner in real time");
        await exerciseBoard(page);
        console.log("parity complete");
        await verifyTasks(page, member);
        console.log(
          "Task assignment, dependency, lifecycle, reminder and delivery complete"
        );
        await page.goto("/board/c/workspace/docs");
        await publish(page);
        await verifyFeedback(page, member);
        const suggestions = await verifyGeneration(page, calls);
        const savedThread = page.url();
        await verifyInbox(page, member);
        await scenario.verify(page, member);
        console.log(
          "Verified parallel worker runs, ambient delivery, cancellation, errors and idempotent retry"
        );
        console.log("mention complete");
        await Promise.all([
          page.goto("about:blank"),
          member.goto("about:blank"),
        ]);
        const plugins = ["feedback", "ai-titles", "followup-suggestions"];
        await board.restart("development", { command: "remove", plugins });
        await page.goto(savedThread);
        const savedReply = page.getByRole("region", {
          name: "Thread",
          exact: true,
        });
        await expect(
          savedReply.getByText("Agent finished", { exact: true })
        ).toBeVisible({ timeout: 15_000 });
        await expect(savedReply.getByTestId("message-downvote")).toHaveCount(0);
        await page.goto("about:blank");
        await board.restart("development", { command: "add", plugins });
        await page.goto(savedThread);
        await expect(
          savedReply.getByTestId("message-downvote")
        ).toHaveAttribute("aria-pressed", "true", { timeout: 15_000 });
        const restored = await page.request.post(suggestions, {
          headers: { origin: board.url },
        });
        expect(await restored.json()).toEqual(questions);
        expect(calls.suggestions).toBe(1);
        console.log(
          "Restored votes and suggestions after removal and reinstall"
        );
        await page.goto("about:blank");
        await findAttachments(member);
        await expect(
          member.getByText("Agent finished", { exact: true })
        ).toBeVisible({ timeout: 15_000 });
        await verifyEditing(page, member);
        if (process.argv.includes("--browsers")) {
          // Run Firefox and WebKit in Node. Bun can hang reaping a browser
          // after it exits. The temporary state lives outside the app.
          const state = path.join(board.cwd, "..", "member.json");
          await member.context().storageState({ path: state });
          await run(
            import.meta.dir,
            ["node", "mobile.ts", board.url, state],
            120_000
          );
          console.log("Firefox and WebKit mobile layout and navigation passed");
        }
        await verifyChannels(page, member);
        await page.goto("/board");
        await verifyWorkspace(page, member, db);
        await verifyBoardLimits(page.request, db, board.url);
        await verifyRevokedUpload(member.request, db, board.url);
        revokeDuringGeneration = async () => {
          await db`update "user" set email_verified=false where email='member@example.com'`;
        };
        const interrupted = await member.request.post(suggestions, {
          headers: { origin: board.url },
        });
        expect(calls.suggestions).toBe(2);
        expect(interrupted.status()).toBe(403);
        const published =
          await db`select output from "BoardReplySuggestions" where output is not null`;
        expect(published).toHaveLength(1);
        const unverified = await member.request.get(me, { headers });
        expect(unverified.status()).toBe(403);
        const denied = await member.request.post(suggestions, {
          headers: { origin: board.url },
        });
        expect(denied.status()).toBe(403);
        expect(calls.suggestions).toBe(2);
        console.log(
          "Recovered the thread and all three attachments after restart"
        );
        if (selfHosted) {
          await member.goto("about:blank");
          await verifyDurableWorker(board, page);
          console.log(
            "Verified direct mention through the built app and durable worker"
          );
        }
        expect(failures).toEqual([]);
      } catch (error) {
        console.error("Installed Board browser errors:", failures);
        console.error("Installed Board navigation errors:", navigationErrors);
        const output = process.env.BOARD_CAPTURE_DIR;
        if (output !== undefined && output !== "") {
          await Promise.allSettled(
            browser.contexts().flatMap((context, index) =>
              context.pages().map(
                async (tab, i) =>
                  await tab.screenshot({
                    path: `${output}/failure-${index}-${i}.png`,
                    timeout: 3000,
                  })
              )
            )
          );
        }
        throw error;
      } finally {
        await db.end();
        await browser.close();
      }
    },
    {
      postgres: selfHosted,
      modelURL: `${gateway.url}v1`,
    }
  );
} finally {
  await gateway.stop(true);
}
