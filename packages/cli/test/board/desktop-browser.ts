import { strict as assert } from "node:assert";
import { createRequire } from "node:module";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { _electron, chromium } from "playwright";
import type { ElectronApplication, Page } from "playwright";
import { expect } from "playwright/test";
import postgres from "postgres";
import { z } from "zod";

const origin = process.argv.at(-1);
assert.ok(origin !== undefined && new URL(origin).hostname === "127.0.0.1");
const {
  BOARD_TEST_DATABASE_URL: database,
  BOARD_TEST_SECRET: secret,
  ...environment
} = process.env;
assert.ok(database !== undefined && new URL(database).hostname === "127.0.0.1");
const companion = process.cwd();
const profile = path.resolve(companion, `../../profile-${Date.now()}`);
const application = path.join(
  companion,
  "out",
  `App-${process.platform}-${process.arch}`
);
const mac = process.platform === "darwin";
// On macOS use Electron to run the packaged archive. LaunchServices would
// otherwise register this temporary application's scheme on the developer Mac.
const executablePath: unknown = mac
  ? createRequire(path.join(companion, "package.json"))("electron")
  : path.join(application, "app");

assert.ok(typeof executablePath === "string");
const archive = path.join(application, "App.app/Contents/Resources/app.asar");
const timeout = 30_000;
// The Mac developer binary is only a launcher. Exercise packaged storage on
// disk across real process exits without registering the temporary scheme.
const bootstrap = path.join(companion, "packaged.cjs");
if (mac) {
  await writeFile(
    bootstrap,
    `
const {app}=require("electron");
app.setAppPath(${JSON.stringify(archive)});
Object.defineProperty(app,"isPackaged",{value:true});
require(${JSON.stringify(archive)});
`
  );
}

const openBoard = async () => {
  const desktop = await _electron.launch({
    cwd: companion,
    executablePath,
    args: [
      `--user-data-dir=${profile}`,
      "--use-mock-keychain",
      "--password-store=basic",
      ...(mac ? [bootstrap] : []),
    ],
    env: {
      ...environment,
      // A launch environment cannot redirect a packaged session.
      ELECTRON_APP_URL: "https://untrusted.example.invalid",
      XDG_CONFIG_HOME: profile,
    },
    timeout,
  });
  return desktop;
};

const signIn = async (desktop: ElectronApplication, page: Page) => {
  const browser = await chromium.launch();
  try {
    // Only substitute the OS handoff. Both sessions, PKCE, the transfer token,
    // preload bridge, HTTP cookies and authenticated requests are real.
    const started = await desktop.evaluateHandle(({ shell }) => {
      const launch = { url: "" };
      // oxlint-disable-next-line require-await -- Match the Electron shell signature.
      shell.openExternal = async (address: string) => {
        launch.url = address;
      };
      return launch;
    });
    await page.getByRole("button", { name: "Continue in browser" }).click();
    await expect
      .poll(async () => await started.evaluate(({ url }) => url), { timeout })
      .toContain(`${origin}/device-login?`);
    const browserUrl = await started.evaluate(({ url }) => url);
    const login = new URL(browserUrl);
    assert.equal(login.origin, origin);
    assert.equal(login.searchParams.get("client_id"), "electron");
    // The native client now enforces S256 without a negotiable method.
    assert.equal(login.searchParams.has("code_challenge_method"), false);
    assert.match(
      login.searchParams.get("code_challenge") ?? "",
      /^[A-Za-z0-9_-]{43}=?$/u
    );
    assert.match(login.searchParams.get("state") ?? "", /^[a-z\d]+$/iu);
    assert.equal(login.searchParams.has("code_verifier"), false);
    const tab = await browser.newPage();
    await tab.goto(`${origin}/api/dev-login`);
    const session = await tab.context().newCDPSession(tab);
    await session.send("Page.enable");
    let callback = "";
    session.on("Page.frameRequestedNavigation", ({ url }) => {
      if (url.startsWith("app://auth/callback#token=")) {
        callback = url;
      }
    });
    await tab.goto(browserUrl);
    await expect.poll(() => callback !== "", { timeout }).toBe(true);
    await desktop.evaluate(({ app }, link) => {
      app.emit("second-instance", {}, ["app", link]);
    }, callback);
    await page.getByRole("button", { name: "New channel" }).waitFor();
  } finally {
    await browser.close();
  }
};

const sendAndDownload = async (page: Page, app: ElectronApplication) => {
  await page.getByRole("button", { name: "New channel" }).click();
  await page.getByLabel("Channel name").fill(`desktop-${Date.now()}`);
  await page.getByRole("button", { name: "Create channel" }).click();
  const composer = page.getByPlaceholder(/Message #desktop/u);
  await composer.fill("Test desktop attachment");
  const bytes = Buffer.from("Desktop attachment contents.");
  await page.getByLabel("Select files").setInputFiles({
    name: "desktop.txt",
    mimeType: "text/plain",
    buffer: bytes,
  });
  await composer.press("Enter");
  const destination = path.join(profile, "saved.txt");
  const download = await app.evaluateHandle(({ session }, file) => {
    const { promise, resolve, reject } = Promise.withResolvers<string>();
    session.defaultSession.once("will-download", (_event, item) => {
      item.setSavePath(file);
      item.once("done", (_done, state) => {
        if (state === "completed") {
          resolve(item.getFilename());
        } else {
          reject(new Error(state));
        }
      });
    });
    return { promise };
  }, destination);
  await page.getByRole("link", { name: "Download desktop.txt" }).click();
  assert.equal(
    await download.evaluate(async ({ promise }) => await promise),
    "desktop.txt"
  );
  assert.deepEqual(await readFile(destination), bytes);
};

const verifyNotifications = async (
  page: Page,
  desktop: ElectronApplication
) => {
  const channel = new URL(page.url()).pathname.slice("/board/c/".length);
  assert.match(channel, /^workspace\/desktop-/u);
  // Capture the OS notification without prompting the developer or showing
  // private message contents. The permission UI, stream and agent write are real.
  await page.addInitScript(() => {
    class Alert extends EventTarget {
      static permission = "granted";
      static requestPermission() {
        document.documentElement.dataset.asked = "yes";
        return this.permission;
      }
      constructor(title: string) {
        super();
        document.documentElement.dataset.notification = title;
        window.addEventListener("activate-alert", () => {
          if (document.documentElement.dataset.notification === title) {
            this.dispatchEvent(new Event("click"));
          }
        });
      }
      close() {
        this.dispatchEvent(new Event("close"));
        delete document.documentElement.dataset.notification;
      }
    }
    Object.defineProperty(window, "Notification", { value: Alert });
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.addInitScript(() => {
    window.addEventListener("click", (event) => {
      if(event.target instanceof HTMLElement){
        const button=event.target.closest("button");
        document.documentElement.dataset.listener=String(typeof button?.onclick);
      }
    }, true);
  });
  page.on("requestfailed", (request) => {
    if (request.failure()?.errorText !== "net::ERR_ABORTED") {
      console.log("DESKTOP-FAIL",request.resourceType(),request.failure()?.errorText);
    }
  });
  await page.goto(`${origin}/settings`);
  const enable = page.getByRole("button", { name: "Enable notifications" });
  console.log("DESKTOP-START", process.env.BOARD_CLICK_MODE, await enable.evaluate(button=>typeof button.onclick));
  if (process.env.BOARD_CLICK_MODE === "hydrated") {
    await expect.poll(async () => await enable.evaluate(button=>typeof button.onclick)).toBe("function");
  }
  await enable.click();
  console.log("DESKTOP-CLICK", await page.evaluate(()=>[document.documentElement.dataset.listener, document.documentElement.dataset.asked]));
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await cdp.detach();
  await page.getByRole("button", { name: "Disable notifications" }).waitFor();
  const events = page.waitForResponse(
    (response) => response.url() === `${origin}/api/workspace/board/events`
  );
  await page.goto(`${origin}/board`);
  await events;
  await page.getByRole("button", { name: "New channel" }).waitFor();
  const me = await page.request.get(`${origin}/api/workspace/board/me`, {
    headers: { "x-chatjs-board": "1" },
  });
  const { actor } = z.object({ actor: z.string() }).parse(await me.json());
  await desktop.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].hide();
  });
  await page.evaluate(() => {
    Object.defineProperty(document, "hasFocus", { value: () => false });
  });
  const parent = await page.request.post(
    `${origin}/api/workspace/board/messages`,
    {
      headers: { origin, "x-chatjs-board": "1" },
      data: { channel, text: "Thread I started" },
    }
  );
  assert.equal(parent.status(), 201);
  const root = z
    .object({ message: z.object({ id: z.string() }) })
    .parse(await parent.json());
  const headers = { authorization: `Bearer ${secret}` };
  const reply = await page.request.post(`${origin}/api/board/messages`, {
    headers,
    data: { re: root.message.id, text: "Another thought" },
  });
  assert.equal(reply.status(), 201);
  await expect(page.locator("html")).toHaveAttribute(
    "data-notification",
    "Thread reply",
    { timeout }
  );
  const task = await page.request.post(`${origin}/api/board/tasks`, {
    headers,
    data: { channel, text: "Review this task", for: actor },
  });
  assert.equal(task.status(), 201);
  await expect(page.locator("html")).toHaveAttribute(
    "data-notification",
    "Task assigned to you",
    { timeout }
  );
  const result = await page.request.post(`${origin}/api/board/messages`, {
    headers,
    data: { channel, text: `Heads up @[${actor}]` },
  });
  assert.equal(result.status(), 201);
  const { message } = z
    .object({ message: z.object({ id: z.string() }) })
    .parse(await result.json());
  await expect(page.locator("html")).toHaveAttribute(
    "data-notification",
    "You were mentioned",
    { timeout }
  );
  await page.evaluate(() => {
    window.dispatchEvent(new Event("activate-alert"));
  });
  await page.waitForURL(`${origin}/board/c/${channel}?thread=${message.id}`);
};

const verifyMembership = async (page: Page) => {
  const sql = postgres(database, { max: 1 });
  try {
    const users =
      await sql`update "user" set email_verified = false where email = 'dev@localhost' returning id`;
    assert.equal(users.length, 1);
    await page.goto(`${origin}/board`);
    await expect(
      page.getByRole("heading", { name: "This workspace is private" })
    ).toBeVisible({ timeout });
    await expect(
      page.getByText("Verify dev@localhost before opening Board.")
    ).toBeVisible();
    await expect(page.getByTestId("board")).toHaveCount(0);
    const denied = await page.request.get(`${origin}/api/workspace/board/me`, {
      headers: { "x-chatjs-board": "1" },
    });
    assert.equal(denied.status(), 403);
    await sql`update "user" set email_verified = true where email = 'dev@localhost'`;
    await page.goto(`${origin}/board`);
    await expect(page.getByTestId("board")).toBeVisible({ timeout });
  } finally {
    await sql.end();
  }
};

let desktop = await openBoard();
try {
  const findPage = () =>
    desktop
      .windows()
      .find((window) => window.url().startsWith(`${origin}/login`));
  await expect.poll(() => findPage() !== undefined, { timeout }).toBe(true);
  let page = findPage();
  assert.ok(page);
  page.setDefaultTimeout(timeout);
  assert.equal(await desktop.evaluate(({ app }) => app.getName()), "App");
  await signIn(desktop, page);
  await desktop.close();
  desktop = await openBoard();
  page = await desktop.firstWindow();
  page.setDefaultTimeout(timeout);
  if (process.platform === "linux") {
    // With the intentionally keyring-free CI profile, relaunch must require login.
    await page.getByRole("button", { name: "Continue in browser" }).waitFor();
    await signIn(desktop, page);
  }
  await page.getByRole("button", { name: "New channel" }).waitFor();
  await sendAndDownload(page, desktop);
  await verifyNotifications(page, desktop);
  await desktop.evaluate(({ app, BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].close();
    app.emit("second-instance", {}, ["app", "app://open/board/tasks"]);
  });
  await page.waitForURL(`${origin}/board/tasks`);
  assert.ok(
    await desktop.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].isVisible()
    )
  );
  await verifyMembership(page);
  await page
    .getByRole("button", { name: /Dev User/u })
    .and(page.locator('[aria-haspopup="menu"]'))
    .click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await page.getByRole("button", { name: "Continue in browser" }).waitFor();
  const result = await page.request.get(`${origin}/board`, { maxRedirects: 0 });
  assert.equal(result.status(), 303);
  await desktop.close();
  desktop = await openBoard();
  page = await desktop.firstWindow();
  await page
    .getByRole("button", { name: "Continue in browser" })
    .waitFor({ timeout });
} finally {
  await desktop.close();
}
