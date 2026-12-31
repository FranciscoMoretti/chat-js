import { chromium, expect as baseExpect } from "playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";
import { withBoard } from "./runtime";
import { model, answer } from "./model";
import { z } from "zod";

// Page timeouts do not apply to Playwright assertions. Allow the first
// client render after each cold Next.js restart to load the workspace.
const readyTimeout = 30_000;
const expect = baseExpect.configure({ timeout: readyTimeout });

let requestStarted = false;
const resume = Promise.withResolvers<boolean>();
const revokedAnswer = "Withheld response";
let calls = 0;
const restricted = process.argv.includes("--postgres");
const gateway = model({
  intercept: async () => {
    requestStarted = true;
    await resume.promise;
    return null;
  },
  script: (messages, tools) => {
    expect(tools).toHaveLength(0);
    expect(messages).toContain("private release");
    expect(messages).not.toMatch(/m-fran-[a-f0-9]{16}/u);
    expect(messages).toContain(calls === 0 ? "@fran-2" : "@fran");
    calls += 1;
    return calls === 1 ? revokedAnswer : `Hi @fran! ${answer}`;
  },
});
const output = path.resolve(
  import.meta.dir,
  "../../../../apps/site/uiverify-screenshots/board-workspaces"
);
await mkdir(output, { recursive: true });
try {
  await withBoard(
    async ({ cwd, url, env, restart }) => {
      const db = postgres(z.string().parse(env.DATABASE_URL));
      const browser = await chromium.launch();
      try {
        const options = {
          baseURL: url,
          extraHTTPHeaders: { "Accept-Encoding": "identity" },
          viewport: { width: 1280, height: 820 },
        };
        const ownerContext = await browser.newContext(options);
        const owner = await ownerContext.newPage();
        const teammate = await browser.newPage(options);
        for (const page of [owner, teammate]) {
          page.setDefaultTimeout(readyTimeout);
          page.setDefaultNavigationTimeout(90_000);
          page.on("pageerror", (error) => {
            console.error(error.message);
          });
        }
        const headers = { origin: url, "x-chatjs-board": "1" };
        // Document responses stream through Next.js. Playwright's Node HTTP
        // client under Bun can stall after headers, even without compression.
        const loadDocument = async (
          page: typeof owner,
          link: string,
          redirect: RequestRedirect = "follow"
        ) => {
          const target = new URL(link, url);
          const cookies = await page.context().cookies(target.href);
          const response = await fetch(target, {
            headers: {
              connection: "close",
              cookie: cookies
                .map(({ name, value }) => `${name}=${value}`)
                .join("; "),
            },
            redirect,
            signal: AbortSignal.timeout(readyTimeout),
          });
          await response.arrayBuffer();
          return response.status;
        };
        const login = async (page: typeof owner) => {
          const signed = await fetch(new URL("/api/dev-login", url), {
            redirect: "manual",
          });
          expect(signed.status).toBe(302);
          const cookies = signed.headers.getSetCookie().map((cookie) => {
            const [pair] = cookie.split(";");
            const separator = pair.indexOf("=");
            return {
              name: pair.slice(0, separator),
              value: pair.slice(separator + 1),
              url,
            };
          });
          await page.context().addCookies(cookies);
          if (restricted) {
            expect(await loadDocument(page, "/board", "manual")).toBe(303);
          }
          const address =
            page === teammate ? "alex@example.test" : "fran@company.example";
          await db`UPDATE "user" SET email=${address},name=${page === teammate ? "Frán" : "Fran"} WHERE email='dev@localhost'`;
          const [, status] = await Promise.all([
            page.goto("/board"),
            loadDocument(page, "/board"),
          ]);
          expect(status).toBe(200);
          await page.waitForURL((target) =>
            target.searchParams.has("workspace")
          );
          await expect(
            page.getByRole("button", { name: "general", exact: true })
          ).toBeVisible();
          const id = z
            .uuid()
            .parse(new URL(page.url()).searchParams.get("workspace"));
          return id;
        };
        const second = await login(owner);
        await owner.goto("about:blank");
        // Start the demo after one real signup. Its budget must also cover
        // the existing workspace, which was created without demo fixtures.
        const provider = Bun.file(
          path.join(cwd, "chatjs/providers/gateway.ts")
        );
        const source = await provider.text();
        // OpenAI-compatible discovery omits prices. Give only this isolated
        // test gateway a published price, leaving the production guard intact.
        expect(source).toContain("pricing: {}");
        await Bun.write(
          provider,
          source.replace(
            "pricing: {}",
            'pricing: {input:"0.000001",output:"0.000002"}'
          )
        );
        env.BOARD_DEMO = "1";
        env.BOARD_DEMO_MODEL = "gpt-5-mini";
        await restart();
        const first = await login(teammate);
        await expect(
          teammate.getByText(/We’re a fictional team/u).first()
        ).toBeVisible();
        await teammate.reload();
        await expect(teammate.getByText(/We’re a fictional team/u)).toHaveCount(
          1
        );
        await expect(
          teammate.getByText("Maya · Demo", { exact: true }).first()
        ).toBeVisible();
        await teammate.screenshot({
          animations: "disabled",
          style: "[data-sonner-toaster],time{visibility:hidden}",
          path: path.join(output, "demo.png"),
        });
        expect(first).not.toBe(second);
        await teammate.goto(`/board/inbox?workspace=${first}`);
        const news = teammate.getByRole("region", {
          name: "Inbox",
          exact: true,
        });
        const approval = news.getByRole("button", {
          name: /Approve the welcome screen copy$/u,
        });
        const rollout = news.getByRole("button", {
          name: /Enable the first 10%/u,
        });
        await expect(approval).toContainText("Assigned to you");
        await approval.click();
        const controls = teammate.getByRole("group", {
          name: "Task",
          exact: true,
        });
        await controls.getByRole("button", { name: /^claim$/iu }).click();
        await expect(
          controls.getByRole("button", { name: /^complete$/iu })
        ).toBeVisible();
        await expect(controls).toContainText("Maya · Demo");
        await teammate.screenshot({
          animations: "disabled",
          style: "[data-sonner-toaster],time{visibility:hidden}",
          path: path.join(output, "demo-claim.png"),
        });
        await controls.getByRole("button", { name: /^complete$/iu }).click();
        await expect(rollout).toContainText("Ready to start", {
          timeout: 10_000,
        });
        await expect(
          controls.getByRole("button", { name: /^complete$/iu })
        ).toHaveCount(0);
        if (!restricted) {
          await teammate.goto("about:blank");
          env.BOARD_DEMO = "0";
          await restart();
        }
        await owner.goto(`/board?workspace=${second}`);
        const native = await owner.request.post(
          "/api/auth/organization/create",
          { headers, data: { name: "Extra", slug: "extra" } }
        );
        expect(native.status()).toBe(404);
        const link = `/board?workspace=${second}`;
        const route = (part: string, id = second) =>
          `/api/workspace${part}?workspace=${id}`;
        const anonymous = await browser.newPage(options);
        await anonymous.goto(link);
        expect(new URL(anonymous.url()).searchParams.get("returnTo")).toBe(
          link
        );
        await anonymous.close();
        const settings = route("");
        const threads = `${route("/board/threads")}&channel=w-${second}/general`;
        const messages = route("/board/messages");
        const directory = await teammate.request.get(
          route("/board/members", first),
          { headers }
        );
        expect(directory.status()).toBe(200);
        expect(await directory.text()).not.toContain("-demo");
        const inbox = await teammate.request.get(
          route("/board/me/inbox", first),
          { headers }
        );
        expect(await inbox.text()).toContain("review the two options");
        const upload = await owner.request.post(route("/board/attachments"), {
          headers: {
            ...headers,
            "content-type": "text/plain",
            "x-board-filename": "launch.txt",
          },
          data: Buffer.from("internal document"),
        });
        expect(upload.status()).toBe(201);
        const file = z
          .object({ attachment: z.object({ id: z.string() }) })
          .parse(await upload.json()).attachment.id;
        const download = `/board/attachments/${file}`;
        const send = async (text: string) =>
          await owner.request.post(messages, {
            headers,
            data: {
              text,
              attachments: [file],
              channel: `w-${second}/general`,
              id: crypto.randomUUID(),
            },
          });
        expect(
          await Promise.all([
            loadDocument(owner, link),
            loadDocument(owner, link),
          ])
        ).toEqual([200, 200]);
        expect(await db`SELECT * FROM "BoardWorkspace"`).toHaveLength(2);
        await teammate.goto(link);
        await expect(
          teammate.getByText("This workspace is private")
        ).toBeVisible();
        await teammate.screenshot({
          animations: "disabled",
          fullPage: true,
          style: "[data-sonner-toaster],time{visibility:hidden}",
          path: path.join(output, "no-access.png"),
        });
        for (const part of [
          "",
          "/board/threads",
          "/board/tasks",
          "/board/channels",
          "/board/members",
          "/board/events",
          "/board/typing",
          "/board/me/inbox",
          "/board/me/inbox/events",
          download,
        ]) {
          // oxlint-disable-next-line no-await-in-loop
          const response = await teammate.request.get(route(part), { headers });
          expect(response.status(), part).toBe(403);
        }
        const schedule = await owner.request.post(route("/board/schedules"), {
          headers,
          data: {},
        });
        expect(schedule.status()).toBe(403);
        const post = await send("private release");
        expect(post.ok(), await post.text()).toBe(true);
        const root = z
          .object({ message: z.object({ id: z.string() }) })
          .parse(await post.json()).message.id;
        const stored = await owner.request.get(route(download), { headers });
        expect(await stored.text()).toBe("internal document");
        const other = await teammate.request.get(route(download, first), {
          headers,
        });
        expect(other.ok()).toBe(false);
        const crossed = await teammate.request.post(
          route("/board/messages", first),
          {
            headers,
            data: { channel: `w-${second}/general`, text: "wrong channel" },
          }
        );
        expect(crossed.ok()).toBe(false);
        await owner.reload();
        await expect(
          owner.getByText("private release", { exact: true }).first()
        ).toBeVisible();
        await owner.getByText("Invite people", { exact: true }).click();
        if (restricted) {
          const outside = await owner.request.post(settings, {
            headers,
            data: { action: "invite", email: "outsider@elsewhere.example" },
          });
          expect(outside.status()).toBe(400);
        }
        // Upgrade a directory that predates public handles. A member joining
        // later with the same name must never take the displayed reservation.
        await db`DELETE FROM "BoardHandle" WHERE workspace=${second}`;
        const loadMembers = async () => {
          const response = await owner.request.get(route("/board/members"), {
            headers,
          });
          expect(response.ok()).toBe(true);
          return z
            .array(z.object({ handle: z.string() }))
            .parse(await response.json())
            .map((person) => person.handle);
        };
        const upgraded = await Promise.all([loadMembers(), loadMembers()]);
        expect(upgraded).toEqual([
          ["agent", "fran"],
          ["agent", "fran"],
        ]);
        const reserved =
          await db`SELECT handle FROM "BoardHandle" WHERE workspace=${second}`;
        expect([...reserved]).toEqual([{ handle: "fran" }]);
        const pendingEmail = "cancel@company.example";
        const change = async (action: "invite" | "revoke") =>
          await owner.request.post(settings, {
            headers,
            data: { action, email: pendingEmail },
          });
        const issued = await change("invite");
        expect(issued.status()).toBe(200);
        const cancelled = await change("revoke");
        expect(cancelled.status()).toBe(200);
        expect(
          await db`SELECT * FROM invitation WHERE email=${pendingEmail} AND status='pending'`
        ).toHaveLength(0);
        await owner.getByLabel("Member email").fill("alex@example.test");
        await owner.getByRole("button", { name: "Grant access" }).click();
        await expect(
          owner.getByText("alex@example.test", { exact: true })
        ).toBeVisible();
        await expect(owner.getByText("Invitation pending")).toBeVisible();
        await owner.screenshot({
          animations: "disabled",
          fullPage: true,
          style: "[data-sonner-toaster],time{visibility:hidden}",
          path: path.join(output, "members.png"),
        });
        // Reject only the membership insert in this disposable database.
        // The same invitation must still work after the database recovers.
        await db`ALTER TABLE "member" ADD CONSTRAINT interrupt_accept CHECK (role <> 'member') NOT VALID`;
        try {
          expect(await loadDocument(teammate, link)).toBe(200);
          const pending =
            await db`SELECT id FROM invitation WHERE "organizationId"=${second} AND email='alex@example.test' AND status='pending'`;
          expect(pending).toHaveLength(1);
        } finally {
          await db`ALTER TABLE "member" DROP CONSTRAINT interrupt_accept`;
        }
        await teammate.goto(link);
        await expect(
          teammate.getByText("private release", { exact: true }).first()
        ).toBeVisible();
        await teammate
          .getByRole("button", { name: "general", exact: true })
          .click();
        const draft = teammate.getByRole("textbox", {
          name: "Message",
          exact: true,
        });
        await draft.fill("@fran");
        const picker = teammate.getByRole("group", {
          name: "Mention a member",
        });
        await expect(picker.getByRole("button")).toHaveCount(2);
        await expect(picker).toContainText("@fran-2");
        await picker.screenshot({
          animations: "disabled",
          path: path.join(output, "handles.png"),
        });
        await draft.fill("");
        await draft.press("Escape");
        const ask = teammate.getByRole("button", {
          name: "Ask agent",
          exact: true,
        });
        await ask.click();
        const answerDraft = teammate.getByRole("textbox", {
          name: "Reply",
          exact: true,
        });
        await expect(answerDraft).toHaveValue("@agent ");
        await answerDraft.fill("Check this");
        await ask.click();
        await expect(answerDraft).toHaveValue("@agent Check this");
        await teammate.screenshot({
          animations: "disabled",
          style: "[data-sonner-toaster],time{visibility:hidden}",
          path: path.join(output, "ask-agent.png"),
        });
        await answerDraft.fill("");
        const sharedChannel = `w-${second}/general`;
        const sharedThread = `/board/c/${sharedChannel}?workspace=${second}&thread=${root}`;
        const writer = await ownerContext.newPage();
        await Promise.all([
          writer.goto(sharedThread),
          teammate.goto(sharedThread),
        ]);
        const reply = writer.getByRole("textbox", {
          name: "Reply",
          exact: true,
        });
        await expect(
          teammate.getByRole("textbox", { name: "Reply", exact: true })
        ).toBeVisible();
        await expect(teammate.getByText(/#general · 1 thread/u)).toBeVisible();
        const signal = writer.waitForResponse((response) =>
          response.url().includes(`/messages/${root}/typing`)
        );
        const refresh = teammate.waitForRequest((request) => {
          const { pathname, searchParams } = new URL(request.url());
          return (
            pathname === "/api/workspace/board/typing" &&
            searchParams.get("channel") === sharedChannel &&
            searchParams.get("active") === "1" &&
            Boolean(searchParams.get("after"))
          );
        });
        await reply.fill("Confidential draft");
        const sent = await signal;
        expect(sent.ok(), await sent.text()).toBe(true);
        expect(sent.request().postData()).toBe("{}");
        const typing = teammate.getByText("Fran is typing…", { exact: true });
        await Promise.all([expect(typing).toBeVisible(), refresh]);
        await expect(writer.getByText("Fran is typing…")).toHaveCount(0);
        const captureTyping = async (name: string) =>
          await teammate.screenshot({
            animations: "disabled",
            style: "[data-sonner-toaster],time{visibility:hidden}",
            path: path.join(output, name),
          });
        await captureTyping("typing.png");
        const otherTyping = await teammate.request.get(
          `${route("/board/typing", first)}&channel=${sharedChannel}`,
          { headers }
        );
        expect(otherTyping.status()).toBe(400);
        await expect(typing).toHaveCount(0, { timeout: 12_000 });
        await captureTyping("typing-expired.png");
        await reply.fill("");
        const pause = Promise.withResolvers<boolean>();
        await writer.route(
          "**/api/workspace/board/messages?*",
          async (request) => {
            await pause.promise;
            await request.fulfill({
              status: 503,
              json: { error: { message: "Try again later" } },
            });
          },
          { times: 1 }
        );
        await reply.fill("The draft looks good");
        await reply.press("Enter");
        const pending = writer.getByTestId("pending-posts");
        await expect(pending).toContainText("Sending…");
        await expect(reply).toHaveValue("");
        await writer.screenshot({
          animations: "disabled",
          style: "[data-sonner-toaster],time{visibility:hidden}",
          path: path.join(output, "sending.png"),
        });
        pause.resolve(true);
        await expect(pending).toContainText("Try again later");
        await writer.screenshot({
          animations: "disabled",
          style: "[data-sonner-toaster],time{visibility:hidden}",
          path: path.join(output, "retry.png"),
        });
        await pending.getByRole("button", { name: "Retry" }).click();
        await expect(pending).toHaveCount(0);
        await expect(
          teammate.getByText("The draft looks good", { exact: true })
        ).toHaveCount(1);
        await writer.close();
        await teammate.goto(`/board/inbox?workspace=${second}`);
        const inboxView = teammate.getByRole("region", {
          name: "Inbox",
          exact: true,
        });
        await expect(inboxView).toBeVisible();
        const me = await teammate.request.get(route("/board/me"), { headers });
        const { actor } = z
          .object({ actor: z.string() })
          .parse(await me.json());
        const taskDirectory = await owner.request.get(route("/board/members"), {
          headers,
        });
        const agent = z
          .array(z.object({ actor: z.string(), kind: z.string() }))
          .parse(await taskDirectory.json())
          .find((person) => person.kind === "agent");
        if (!agent) {
          throw new Error("Missing agent in the mention directory.");
        }
        const agentTask = await owner.request.post(route("/board/tasks"), {
          headers,
          data: {
            channel: sharedChannel,
            text: "Cannot execute",
            for: agent.actor,
          },
        });
        expect(agentTask.status()).toBe(400);
        const prerequisite = await owner.request.post(route("/board/tasks"), {
          headers,
          data: {
            channel: sharedChannel,
            text: "Draft release notes",
            claim: true,
          },
        });
        expect(prerequisite.ok(), await prerequisite.text()).toBe(true);
        const { task, claim } = z
          .object({
            task: z.object({ id: z.string() }),
            claim: z.object({ epoch: z.number(), token: z.string() }),
          })
          .parse(await prerequisite.json());
        const assigned = await owner.request.post(route("/board/tasks"), {
          headers,
          data: {
            channel: sharedChannel,
            text: "Review release notes",
            needs: [task.id],
            for: actor,
          },
        });
        expect(assigned.ok(), await assigned.text()).toBe(true);
        const row = inboxView.getByRole("button", {
          name: /Review release notes/u,
        });
        await expect(row).toContainText("Assigned to you", { timeout: 10_000 });
        await expect(row).not.toContainText("0 unread");
        await expect(
          teammate.getByLabel("1 unread", { exact: true })
        ).toBeVisible();
        const assignedId = z
          .object({ task: z.object({ id: z.string() }) })
          .parse(await assigned.json()).task.id;
        const reassign = await owner.request.post(
          route(`/board/tasks/${assignedId}/assign`),
          {
            headers,
            data: { for: agent.actor },
          }
        );
        expect(reassign.status()).toBe(400);
        const markElsewhere = async (unread: boolean) => {
          const response = await teammate.request.post(
            route("/board/me/inbox/read"),
            { headers, data: { id: assignedId, unread } }
          );
          expect(response.ok()).toBe(true);
        };
        await markElsewhere(false);
        await expect(row).not.toContainText("Assigned to you", {
          timeout: 5000,
        });
        await markElsewhere(true);
        await expect(row).toContainText("1 unread", { timeout: 5000 });
        await row.click();
        await expect(row).not.toContainText("1 unread");
        await teammate.reload();
        await expect(row).toBeVisible();
        await expect(row).not.toContainText("Assigned to you");
        await teammate.getByRole("button", { name: "Close thread" }).click();
        const completed = await owner.request.post(
          route(`/board/tasks/${task.id}/complete`),
          { headers, data: claim }
        );
        expect(completed.ok(), await completed.text()).toBe(true);
        await expect(row).toContainText("Ready to start", { timeout: 10_000 });
        await teammate.screenshot({
          animations: "disabled",
          style: "[data-sonner-toaster],time{visibility:hidden}",
          path: path.join(output, "task-inbox.png"),
        });
        await row.click();
        await expect(row).not.toContainText("Ready to start");
        const review = await ownerContext.newPage();
        try {
          await db`UPDATE "user" SET name='Fran' WHERE email='alex@example.test'`;
          await review.goto(
            `/board/c/${sharedChannel}?workspace=${second}&thread=${assignedId}`
          );
          await review.getByRole("button", { name: "Task details" }).click();
          const assignee = review.getByLabel("Assigned to");
          await expect(assignee.locator("option")).toHaveText([
            "Anyone",
            /Fran · @fran(?:-2)?$/u,
            /Fran · @fran(?:-2)?$/u,
          ]);
          await expect(assignee.locator("option:checked")).toHaveText(
            "Fran · @fran-2"
          );
          await expect(
            assignee.getByRole("option", { name: "Fran · @fran", exact: true })
          ).toHaveCount(1);
          await review.screenshot({
            animations: "disabled",
            style: "[data-sonner-toaster],time{visibility:hidden}",
            path: path.join(output, "assignees.png"),
          });
        } finally {
          await review.close();
          await db`UPDATE "user" SET name='Frán' WHERE email='alex@example.test'`;
        }
        await teammate.goto(link);
        await teammate
          .getByRole("button", { name: /’s workspace/u })
          .first()
          .click();
        await expect(
          teammate.getByRole("menuitem", { name: "Frán’s workspace" })
        ).toBeVisible();
        await teammate.screenshot({
          animations: "disabled",
          style: "[data-sonner-toaster],time{visibility:hidden}",
          path: path.join(output, "switcher.png"),
        });
        await teammate
          .getByRole("menuitem", { name: "Frán’s workspace" })
          .click();
        await expect(teammate).toHaveURL(new RegExp(first, "u"));
        await expect(
          teammate.getByRole("button", { name: "general", exact: true })
        ).toBeVisible();
        await expect(
          teammate.getByText("private release", { exact: true })
        ).toHaveCount(0);
        const admitted = await teammate.request.get(threads, { headers });
        expect(admitted.status()).toBe(200);
        const members =
          await db`SELECT handle FROM "BoardHandle" WHERE "workspace"=${second} ORDER BY handle`;
        expect([...members]).toEqual([
          { handle: "fran" },
          { handle: "fran-2" },
        ]);
        const personal =
          await db`SELECT handle FROM "BoardHandle" WHERE "workspace"=${first}`;
        expect(personal[0]?.handle).toBe("fran");
        const typed = await teammate.request.post(messages, {
          headers,
          data: { re: root, text: "Hi @FRAN!" },
        });
        expect(typed.ok(), await typed.text()).toBe(true);
        const ownerActor = z
          .object({ message: z.object({ text: z.string() }) })
          .parse(await typed.json()).message.text;
        expect(ownerActor).toMatch(/^Hi @\[[^\]]+\]!$/u);
        await owner.reload();
        await expect(owner.getByText("Member", { exact: true })).toBeVisible();
        const escalation = await teammate.request.post(settings, {
          headers,
          data: { action: "invite", email: "someone@example.test" },
        });
        expect(escalation.status()).toBe(403);
        const delayed = await teammate.request.post(messages, {
          headers,
          data: {
            id: crypto.randomUUID(),
            re: root,
            text: "@agent review this before I leave",
          },
        });
        expect(delayed.ok()).toBe(true);
        await expect.poll(() => requestStarted, { timeout: 60_000 }).toBe(true);
        const presence = `${route("/board/typing")}&channel=${sharedChannel}`;
        const snapshot = await teammate.request.get(presence, { headers });
        const { cursor } = z
          .object({ cursor: z.string() })
          .parse(await snapshot.json());
        // A read already waiting for a change must lose access on revocation.
        const waiting = teammate.request.get(
          `${presence}&after=${encodeURIComponent(cursor)}`,
          { headers }
        );
        const observer = await ownerContext.newPage();
        await observer.goto(sharedThread);
        await expect(observer.getByText("Agent is typing…")).toBeVisible();
        await observer.screenshot({
          animations: "disabled",
          style: "[data-sonner-toaster],time{visibility:hidden}",
          path: path.join(output, "agent-typing.png"),
        });
        await observer.close();
        const revoke = await owner.request.post(settings, {
          headers,
          data: { action: "revoke", email: "alex@example.test" },
        });
        expect(revoke.status()).toBe(200);
        const wakeReader = await owner.request.post(
          route(`/board/messages/${root}/typing`),
          { headers, data: {} }
        );
        expect(wakeReader.ok()).toBe(true);
        const revokedRead = await waiting;
        expect(revokedRead.status()).toBe(403);
        expect(await loadMembers()).toEqual(["agent", "fran"]);
        const kept =
          await db`SELECT handle FROM "BoardHandle" WHERE workspace=${second} ORDER BY handle`;
        expect([...kept]).toEqual([...members]);
        const run = `/api/board-runs/${root}?workspace=${second}`;
        const revokedRun = await teammate.request.get(run, { headers });
        expect(revokedRun.status()).toBe(403);
        const refused = await teammate.request.get(threads, { headers });
        expect(refused.status()).toBe(403);
        const revokedTyping = await teammate.request.post(
          route(`/board/messages/${root}/typing`),
          { headers, data: {} }
        );
        expect(revokedTyping.status()).toBe(403);
        const lost = await teammate.request.get(route(download), { headers });
        expect(lost.status()).toBe(403);
        const denied = await teammate.request.post(messages, {
          headers,
          data: { re: root, text: "denied" },
        });
        expect(denied.status()).toBe(403);
        if (restricted) {
          // Rejoining before generation completes must not reactivate the old turn.
          const reissued = await owner.request.post(settings, {
            headers,
            data: { action: "invite", email: "alex@example.test" },
          });
          expect(reissued.ok()).toBe(true);
          expect(await loadDocument(teammate, link)).toBe(200);
          const rejoined = await teammate.request.get(threads, { headers });
          expect(rejoined.ok()).toBe(true);
        }
        resume.resolve(true);
        await expect
          .poll(
            async () => {
              const state = await owner.request.get(run, { headers });
              return await state.text();
            },
            { timeout: 60_000 }
          )
          .toMatch(/"(?:completed|cancelled|failed)"/u);
        const mention = await owner.request.post(messages, {
          headers,
          data: {
            id: crypto.randomUUID(),
            re: root,
            text: "@agent summarize this",
          },
        });
        expect(mention.ok(), await mention.text()).toBe(true);
        await expect
          .poll(
            async () => {
              const result = await owner.request.get(
                route(`/board/messages/${root}`),
                { headers }
              );
              return await result.text();
            },
            { timeout: 90_000 }
          )
          .toContain(answer);
        const finalThread = await owner.request.get(
          route(`/board/messages/${root}`),
          { headers }
        );
        expect(await finalThread.text()).not.toContain(revokedAnswer);
        expect(await finalThread.text()).toContain(`${ownerActor} ${answer}`);
        // The SDK stores actor IDs. An installed search must accept a public
        // handle and return the agent's reply without showing the stored ID.
        // Keep the reader's connections independent of the owner's long polls.
        const reader = await browser.newPage({
          ...options,
          storageState: await ownerContext.storageState(),
        });
        // Fetch the directory immediately and delay only its delivery.
        // The open search must recover without a second keystroke.
        const directoryReady = Promise.withResolvers<boolean>();
        const directoryPattern = "**/api/workspace/board/members?*";
        await reader.route(directoryPattern, async (request) => {
          const response = await request.fetch({ maxRetries: 0 });
          await directoryReady.promise;
          await request.fulfill({ response });
        });
        await reader.goto(sharedThread);
        await reader.getByRole("button", { name: "Search Board" }).click();
        const search = reader.getByRole("dialog", { name: "Search Board" });
        const firstSearch = reader.waitForResponse((response) => {
          const requested = new URL(response.url());
          return (
            requested.pathname.endsWith("/board/threads") &&
            requested.searchParams.get("text") === "@fran"
          );
        });
        const membersResponse = reader.waitForResponse(directoryPattern);
        try {
          await search
            .getByRole("combobox", { name: "Search Board messages" })
            .fill("@fran");
          const initialResult = await firstSearch;
          expect(initialResult.status()).toBe(200);
          await expect(search).toContainText(
            "No matching messages on these pages."
          );
        } finally {
          directoryReady.resolve(true);
        }
        const directoryResponse = await membersResponse;
        expect(directoryResponse.status()).toBe(200);
        await expect(search).toContainText(`Hi @fran! ${answer}`);
        await expect(search).not.toContainText("@[");
        await reader.keyboard.press("Escape");
        await reader.getByRole("button", { name: "Close thread" }).click();
        const threadsRoute = "**/api/workspace/board/threads?*";
        await reader.route(threadsRoute, async (request) => {
          await request.fulfill({
            status: 503,
            json: { error: { message: "Offline" } },
          });
        });
        const message = reader.getByRole("textbox", {
          name: "Message",
          exact: true,
        });
        await message.fill("Sent before going offline");
        await message.press("Enter");
        const retained = reader.getByTestId("pending-posts");
        await expect(retained).toContainText("Sent · Couldn’t refresh");
        await retained.screenshot({
          animations: "disabled",
          path: path.join(output, "refresh.png"),
        });
        await reader.unroute(threadsRoute);
        await retained.getByRole("button", { name: "Refresh" }).click();
        await expect(retained).toHaveCount(0);
        await expect(
          reader.getByText("Sent before going offline", { exact: true })
        ).toHaveCount(1);
        await reader.close();
        if (restricted) {
          const usage =
            await db`SELECT used FROM "BoardAgentBudget" WHERE key='daily-cents'`;
          expect(usage[0]?.used).toBeGreaterThan(0);
          env.AUTH_BLOCKED_EMAILS = "fran@company.example";
          await restart();
          const expired = await owner.request.get(threads, { headers });
          expect(expired.status()).toBe(401);
          const stillAllowed = await teammate.request.get(
            route("/board/me", first),
            { headers }
          );
          expect(stillAllowed.status()).toBe(200);
        }
      } finally {
        resume.resolve(true);
        await browser.close();
        await db.end();
      }
    },
    {
      plugins: ["search", "attachment-uploads", "device-notifications"],
      postgres: restricted,
      restrictAccess: restricted,
      modelURL: `${gateway.url.origin}/v1`,
      personal: true,
    }
  );
} finally {
  await gateway.stop(true);
}
