import { chromium, expect } from "playwright/test";
import type { Page } from "playwright/test";
import postgres from "postgres";
import { z } from "zod";
import { agentPresets } from "../../../registry/agent-presets";
import { model } from "./model";
import { withBoard } from "./runtime";

const subjects = ["Amber-draft", "Cobalt-draft"];
const paths = new Set<string>();
const summary = "The report is ready.";
const finding = (subject: string) => `Private findings for ${subject}.`;
const report = (subject: string) =>
  `# Research findings\n\n${finding(subject)}\n\n[Fixture source](https://example.com/${subject})`;

// Script the provider only. EVE must request the installed tool, execute its
// child sessions, persist and read the notes, and deliver the original file.
const gateway = model({
  script(messages, tools) {
    const subject = subjects.find((value) => messages.includes(value));
    if (subject === undefined) {
      throw new Error("Research phase lost its input.");
    }
    const structured = tools.find((tool) => tool.name === "eve__reply");
    const schema = JSON.stringify(structured?.parameters ?? {});
    if (schema.includes("need_clarification")) {
      return {
        name: "eve__reply",
        input: {
          need_clarification: false,
          question: "",
          verification: "All details supplied.",
        },
      };
    }
    if (schema.includes("research_brief")) {
      return {
        name: "eve__reply",
        input: {
          research_brief: `Compare the sources for ${subject}`,
          title: "Research findings",
        },
      };
    }
    if (schema.includes("topics")) {
      const complete = messages.includes(`Saved notes for ${subject}`);
      return {
        name: "eve__reply",
        input: { complete, topics: complete ? [] : [`Notes on ${subject}`] },
      };
    }
    if (messages.includes("Return comprehensive raw findings")) {
      return `Source observations for ${subject}`;
    }
    if (messages.includes("The workflow will publish your reply")) {
      if (!messages.includes(`Saved notes for ${subject}`)) {
        throw new Error("Final report missing its research notes");
      }
      return report(subject);
    }
    if (messages.includes(`Source observations for ${subject}`)) {
      return `Saved notes for ${subject}`;
    }
    if (!messages.includes('"role":"tool"')) {
      return {
        name: "deepResearch",
        input: { request: `Research ${subject}` },
      };
    }
    const path = /\/reports\/run-[\w-]+\/report\.md/u.exec(messages)?.[0];
    if (path === undefined) {
      throw new Error("Missing per-call report path.");
    }
    paths.add(path);
    return summary;
  },
});
const boardHeaders = { "x-chatjs-board": "1" };
// Bun's Playwright client can stall after gzip headers on reads and writes.
// Leave browser traffic, CSV downloads and the anonymous fetch unchanged.
const apiEncoding = { "Accept-Encoding": "identity" };
const headers = { ...boardHeaders, ...apiEncoding };
const channel = "workspace/docs";
const agentReply = z.object({
  text: z.string(),
  by: z.object({ actor: z.string() }),
  attachments: z.array(z.unknown()),
});
const read = async (page: Page, id: string) => {
  const response = await page.request.get(
    `/api/workspace/board/messages/${id}`,
    {
      headers,
    }
  );
  expect(response.status()).toBe(200);
  return z.object({ replies: z.array(agentReply) }).parse(await response.json())
    .replies;
};
const verify = async (page: Page, subject: string) => {
  // A teammate can still read and download source files with no UI plugins.
  const source = Buffer.from(`subject,version\n${subject},1\n`);
  const filename = `${subject}.csv`;
  const upload = await page.request.post("/api/workspace/board/attachments", {
    headers: {
      ...headers,
      origin: new URL(page.url()).origin,
      "content-type": "text/csv",
      "x-board-filename": filename,
    },
    data: source,
  });
  expect(upload.status()).toBe(201);
  const { attachment } = z
    .object({ attachment: z.object({ id: z.string() }) })
    .parse(await upload.json());
  const post = await page.request.post("/api/workspace/board/messages", {
    headers: { origin: new URL(page.url()).origin, ...headers },
    data: {
      channel,
      attachments: [attachment.id],
      text: `@agent Research ${subject}`,
    },
  });
  expect(post.status(), await post.text()).toBe(201);
  const {
    message: { id },
  } = z
    .object({ message: z.object({ id: z.string() }) })
    .parse(await post.json());
  await page.goto(`/board/c/${channel}?thread=${id}`);
  const thread = page.getByRole("region", { name: "Thread", exact: true });
  await expect(thread.getByText("Agent finished", { exact: true })).toBeVisible(
    { timeout: 120_000 }
  );
  await expect(thread.getByText(finding(subject), { exact: true })).toBeVisible(
    { timeout: 15_000 }
  );
  await expect(thread.getByText(summary, { exact: true })).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Search Board" })).toHaveCount(
    0
  );
  await expect(
    thread.getByRole("button", { name: `Preview ${filename}` })
  ).toHaveCount(0);
  const link = thread.getByRole("link", { name: `Download ${filename}` });
  const href = await link.getAttribute("href");
  if (href === null) {
    throw new Error("Missing source file link");
  }
  const download = await page.request.get(href);
  expect(await download.body()).toEqual(source);
  // Streamdown's safe link asks the user to confirm before opening another site.
  await thread
    .getByRole("button", { name: "Fixture source" })
    .click({ timeout: 8000 });
  await expect(
    page.getByText(`https://example.com/${subject}`, { exact: true })
  ).toBeVisible();
  await page.keyboard.press("Escape");
  const replies = await read(page, id);
  expect(replies).toHaveLength(2);
  expect(replies.map((reply) => reply.text).toSorted()).toEqual(
    [report(subject), summary].toSorted()
  );
  for (const reply of replies) {
    expect(reply.by.actor).toMatch(/\+agent$/u);
    expect(reply.attachments).toEqual([]);
  }
  return { id, replies };
};
try {
  await withBoard(
    async (board) => {
      const browser = await chromium.launch();
      const databaseUrl = board.env.DATABASE_URL;
      if (databaseUrl === undefined || databaseUrl === "") {
        throw new Error("No fixture database");
      }
      const db = postgres(databaseUrl);
      try {
        const member = await browser.newPage({ baseURL: board.url });
        await member.goto("/api/dev-login");
        await db`update "user" set email='member@example.com',name='Team Member' where email='dev@localhost'`;
        const owner = await browser.newPage({ baseURL: board.url });
        await owner.goto("/api/dev-login");
        const [a, b] = await Promise.all([
          verify(owner, subjects[0]),
          verify(member, subjects[1]),
        ]);
        expect(paths.size).toBe(2);
        await Promise.all([
          owner.goto("about:blank"),
          member.goto("about:blank"),
        ]);
        await board.restart();
        expect(await read(owner, b.id)).toEqual(b.replies);
        expect(await read(member, a.id)).toEqual(a.replies);
        const endpoint = new URL(
          `/api/workspace/board/messages/${a.id}`,
          board.url
        );
        const anonymous = await fetch(endpoint, { headers: boardHeaders });
        expect(anonymous.status).toBe(401);
        const revoked = await owner.request.post("/api/workspace", {
          headers: { ...apiEncoding, origin: board.url },
          data: { action: "revoke", email: "member@example.com" },
        });
        expect(revoked.ok()).toBe(true);
        const blocked = await member.request.get(endpoint.href, { headers });
        expect(blocked.status()).toBe(403);
        console.log(
          "Verified concurrent native report delivery, isolation and workspace access after restart."
        );
      } finally {
        await db.end();
        await browser.close();
      }
    },
    {
      plugins: ["research-reports"],
      eve: agentPresets.research.items,
      modelURL: `${gateway.url}v1`,
    }
  );
} finally {
  await gateway.stop(true);
}
