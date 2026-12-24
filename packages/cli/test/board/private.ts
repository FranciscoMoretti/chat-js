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
    calls += 1;
    return calls === 1 ? revokedAnswer : answer;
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
        const owner = await browser.newPage(options);
        const teammate = await browser.newPage(options);
        for (const page of [owner, teammate]) {
          page.setDefaultTimeout(readyTimeout);
          page.setDefaultNavigationTimeout(90_000);
          page.on("pageerror", (error) => {
            console.error(error.message);
          });
        }
        const headers = { origin: url, "x-chatjs-board": "1" };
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
            const blocked = await page.request.get("/board", {
              maxRedirects: 0,
            });
            expect(blocked.status()).toBe(303);
          }
          const address =
            page === teammate ? "alex@example.test" : "fran@company.example";
          await db`UPDATE "user" SET email=${address},name=${page === teammate ? "Alex" : "Fran"} WHERE email='dev@localhost'`;
          await Promise.all([page.goto("/board"), page.request.get("/board")]);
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
        await teammate.screenshot({
          animations: "disabled",
          style: "[data-sonner-toaster],time{visibility:hidden}",
          path: path.join(output, "demo.png"),
        });
        expect(first).not.toBe(second);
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
        await Promise.all([owner.request.get(link), owner.request.get(link)]);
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
          "/board/me/inbox",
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
          await teammate.request.get(link);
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
          .getByRole("button", { name: /’s workspace/u })
          .first()
          .click();
        await expect(
          teammate.getByRole("menuitem", { name: "Alex’s workspace" })
        ).toBeVisible();
        await teammate.screenshot({
          animations: "disabled",
          style: "[data-sonner-toaster],time{visibility:hidden}",
          path: path.join(output, "switcher.png"),
        });
        await teammate
          .getByRole("menuitem", { name: "Alex’s workspace" })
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
          await db`SELECT role FROM "member" WHERE "organizationId"=${second}`;
        expect(members).toHaveLength(2);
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
        const revoke = await owner.request.post(settings, {
          headers,
          data: { action: "revoke", email: "alex@example.test" },
        });
        expect(revoke.status()).toBe(200);
        resume.resolve(true);
        const run = `/api/board-runs/${root}?workspace=${second}`;
        const revokedRun = await teammate.request.get(run, { headers });
        expect(revokedRun.status()).toBe(403);
        await expect
          .poll(
            async () => {
              const state = await owner.request.get(run, { headers });
              return await state.text();
            },
            { timeout: 60_000 }
          )
          .toMatch(/"(?:completed|cancelled|failed)"/u);
        const refused = await teammate.request.get(threads, { headers });
        expect(refused.status()).toBe(403);
        const lost = await teammate.request.get(route(download), { headers });
        expect(lost.status()).toBe(403);
        const denied = await teammate.request.post(messages, {
          headers,
          data: { re: root, text: "denied" },
        });
        expect(denied.status()).toBe(403);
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
