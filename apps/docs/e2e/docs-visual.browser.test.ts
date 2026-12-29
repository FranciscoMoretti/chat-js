import { expect, test } from "vitest";
import { takeSnapshot } from "@uiverify/vitest";

const pages = [
  { name: "app-chat", section: "Chat", path: "/docs/core/chat" },
  { name: "app-board", section: "Board", path: "/docs/core/board" },
  { name: "board-threads", section: "Board", path: "/docs/core/board-threads" },
  { name: "board-tasks", section: "Board", path: "/docs/core/board-tasks" },
  {
    name: "model-selection",
    section: "Chat",
    path: "/docs/core/model-selection",
  },
  { name: "project-structure", path: "/docs/project-structure" },
  {
    name: "file-conventions",
    section: "Framework",
    path: "/docs/reference/file-conventions",
  },
  { name: "config-reference", path: "/docs/reference/config" },
  { name: "application-apis", path: "/docs/reference/application-apis" },
  {
    name: "board-operations",
    section: "Deployment",
    path: "/docs/deployment/board",
  },
  { name: "agent", section: "Agent", path: "/docs/core/agent" },
  { name: "channels", section: "Agent", path: "/docs/core/channels" },
  { name: "using-plugins", path: "/docs/plugins/using-plugins" },
  { name: "plugin-authoring", path: "/docs/plugins/build" },
  { name: "model-picker", path: "/docs/plugins/model-picker" },
  { name: "mcp-plugin", path: "/docs/plugins/mcp" },
  { name: "attachments-plugin", path: "/docs/plugins/attachments" },
  { name: "plugins", path: "/docs/plugins/overview" },
  {
    name: "plugin-api",
    path: "/docs/reference/plugin-api",
  },
  { name: "suggestions-plugin", path: "/docs/plugins/followup-suggestions" },
  { name: "ai-titles-plugin", path: "/docs/plugins/ai-titles" },
  { name: "sharing-plugin", path: "/docs/plugins/sharing" },
  { name: "search-plugin", path: "/docs/plugins/search" },
  { name: "feedback-plugin", path: "/docs/plugins/feedback" },
  { name: "projects-plugin", path: "/docs/plugins/projects" },
  { name: "threads", section: "Packages", path: "/docs/threads" },
  { name: "database", path: "/docs/reference/database" },
  {
    name: "environment",
    section: "Framework",
    path: "/docs/reference/env-vars",
  },
  { name: "routing", section: "Framework", path: "/docs/reference/routing" },
  { name: "storage", path: "/docs/storage" },
  { name: "custom-storage", path: "/docs/storage/build" },
  { name: "home", path: "/docs" },
  { name: "registry", path: "/docs/registry" },
  { name: "registry-installation", path: "/docs/registry/installation" },
  { name: "registry-gateway-api", path: "/docs/reference/registry/gateway" },
  { name: "registry-tool-api", path: "/docs/reference/registry/tool" },
  { name: "registry-sandbox-api", path: "/docs/reference/registry/sandbox" },
  { name: "registry-plugin-api", path: "/docs/reference/registry/plugin" },
  {
    name: "registry-manual",
    section: "Registry",
    path: "/docs/registry/manual",
  },
  { name: "tool-runtime", path: "/docs/reference/tool-runtime" },
  { name: "tool-overview", path: "/docs/tools/overview" },
  { name: "install-tool", path: "/docs/tools/install" },
  { name: "registry-create", path: "/docs/registry/create" },
  { name: "storage-providers", path: "/docs/storage/providers" },
  { name: "sandbox-providers", path: "/docs/sandboxes/providers" },
  { name: "sandbox-build", path: "/docs/sandboxes/build" },
  { name: "gateways", path: "/docs/gateways/overview" },
  { name: "vercel-gateway", path: "/docs/gateways/vercel" },
  { name: "openai-gateway", path: "/docs/gateways/openai" },
  { name: "openrouter-gateway", path: "/docs/gateways/openrouter" },
  { name: "compatible-gateway", path: "/docs/gateways/openai-compatible" },
  { name: "litellm-gateway", path: "/docs/gateways/litellm" },
  { name: "prompts", section: "Agent", path: "/docs/customization/prompts" },
  { name: "custom-gateway", path: "/docs/gateways/build" },
  { name: "tools", path: "/docs/tools/build" },
  { name: "namespaces", path: "/docs/registry/namespaces" },
  { name: "third-party-registry", path: "/docs/registry/publish" },
  { name: "generate-image", path: "/docs/tools/generate-image" },
  { name: "generate-video", path: "/docs/tools/generate-video" },
  { name: "quickstart", path: "/docs/quickstart" },
  { name: "cli", path: "/docs/cli" },
  { name: "cli-create", path: "/docs/cli/create" },
  { name: "cli-add", path: "/docs/cli/add" },
  { name: "cli-setup", path: "/docs/cli/setup" },
  { name: "changelog", path: "/docs/changelog" },
  {
    name: "testing",
    section: "Development",
    path: "/docs/development/testing",
  },
  {
    name: "local-sign-in",
    section: "Development",
    path: "/docs/development/local-sign-in",
  },
  {
    name: "tool-selection",
    section: "Chat",
    path: "/docs/core/tool-selection",
  },
  { name: "evaluations", section: "Agent", path: "/docs/core/evaluations" },
  { name: "tool-rendering", section: "Tools", path: "/docs/tools/rendering" },
  {
    name: "chat-layout",
    section: "Customization",
    path: "/docs/customization/chat-layout",
  },
  {
    name: "component-registries",
    section: "Customization",
    path: "/docs/customization/component-registries",
  },
  {
    name: "integrations",
    section: "Customization",
    path: "/docs/customization/integrations",
  },
  { name: "cli-status", section: "CLI", path: "/docs/cli/status" },
  { name: "cli-config", section: "CLI", path: "/docs/cli/config" },
  {
    name: "client-slots",
    section: "Extension contracts",
    path: "/docs/reference/slots/client",
  },
  {
    name: "server-slots",
    section: "Extension contracts",
    path: "/docs/reference/slots/server",
  },
  {
    name: "worker-slots",
    section: "Extension contracts",
    path: "/docs/reference/slots/worker",
  },
  { name: "deployment", path: "/docs/deployment" },
  {
    name: "vercel-hosting",
    section: "Hosting",
    path: "/docs/deployment/vercel",
  },
  {
    name: "docker-hosting",
    section: "Hosting",
    path: "/docs/deployment/docker",
  },
  {
    name: "self-hosted",
    section: "Hosting",
    path: "/docs/deployment/self-hosted",
  },
  { name: "sandboxes", path: "/docs/sandboxes" },
  { name: "web-search", path: "/docs/tools/web-search" },
  { name: "deep-research", path: "/docs/tools/deep-research" },
  { name: "code-execution", path: "/docs/tools/code-execution" },
  { name: "canvas", path: "/docs/tools/canvas" },
  { name: "conversations", section: "Chat", path: "/docs/core/conversations" },
  { name: "architecture", path: "/docs/core/architecture" },
  {
    name: "applications-and-agents",
    path: "/docs/core/applications-and-agents",
  },
  { name: "data-and-persistence", path: "/docs/core/data-and-persistence" },
  { name: "composition", path: "/docs/core/composition" },
  { name: "configuration", path: "/docs/core/configuration" },
  { name: "source-ownership", path: "/docs/core/source-ownership" },
  { name: "execution", section: "Chat", path: "/docs/core/execution" },
  { name: "tool-calls", section: "Agent", path: "/docs/core/tool-calls" },
  { name: "identity", path: "/docs/core/authentication" },
  { name: "authentication", path: "/docs/customization/authentication" },
  { name: "models", section: "Agent", path: "/docs/customization/models" },
  { name: "credits", path: "/docs/plugins/credits" },
  { name: "desktop-distribution", path: "/docs/deployment/desktop" },
  { name: "cli-sync", path: "/docs/cli/sync" },
  { name: "cli-remove", path: "/docs/cli/remove" },
  { name: "reasoning", section: "Agent", path: "/docs/core/reasoning" },
] as const;

const capturePage = async (name: string) => {
  if (name === "home") {
    document.documentElement.dataset.theme = "light";
    await takeSnapshot(name);
    document.documentElement.dataset.theme = "dark";
    await takeSnapshot("home-dark");
  } else {
    await takeSnapshot(name);
  }
};

const checkHeader = (source: Document) => {
  const header = source.querySelector("header");
  const home = header?.querySelector('a[aria-label="ChatJS home"]');
  expect(home?.getAttribute("href")).toBe("https://www.chatjs.dev/");
  expect(home?.textContent?.trim()).toBe("");
  expect(home?.querySelector("svg")?.getBoundingClientRect().width).toBe(24);
  const docs = header?.querySelector(".chatjs-section-nav a:last-child");
  expect(docs?.textContent?.trim()).toBe("Docs");
  expect(docs?.getAttribute("href")).toMatch(/^\/docs\/?$/u);
};

const checkThemeToggle = (source: Document) => {
  const toggle = source.querySelector<HTMLButtonElement>(
    "[data-blume-theme-toggle]"
  );
  if (!toggle) {
    throw new Error("Missing Docs theme toggle");
  }
  const icons = [...toggle.querySelectorAll("svg")];
  const sun = icons.find((icon) => icon.querySelector("circle"));
  const moon = icons.find((icon) => !icon.querySelector("circle"));
  const initiallyDark = source.documentElement.dataset.theme === "dark";
  expect(sun?.checkVisibility()).toBe(!initiallyDark);
  expect(moon?.checkVisibility()).toBe(initiallyDark);
  toggle.click();
  expect(source.documentElement.dataset.theme).toBe(
    initiallyDark ? "light" : "dark"
  );
  expect(sun?.checkVisibility()).toBe(initiallyDark);
  expect(moon?.checkVisibility()).toBe(!initiallyDark);
  toggle.click();
};

const checkIntegrationNavigation = (
  sections: NodeListOf<HTMLDetailsElement>
) => {
  const order = {
    Concepts: [
      "Architecture",
      "Applications and Agents",
      "Slots and APIs",
      "Installation and Configuration",
      "Source Ownership",
      "Data and Persistence",
      "Identity & Access",
    ],
    Applications: ["Chat", "Board"],
    Gateways: ["Overview", "Providers", "Build a gateway"],
    Tools: [
      "Overview",
      "Install a tool",
      "Available tools",
      "Custom Tool Rendering",
      "Build a tool",
    ],
    Plugins: [
      "Overview",
      "Install a plugin",
      "Available plugins",
      "Build a plugin",
    ],
    "File Storage": ["Overview", "Providers", "Build a storage provider"],
    Sandboxes: ["Overview", "Providers", "Build a sandbox provider"],
    Registry: [
      "Registry overview",
      "Install registry items",
      "Registry namespaces",
      "Create a registry",
      "Publish a registry",
      "Manual shadcn packaging",
    ],
    Development: ["Testing", "Local Sign-in"],
    Reference: [
      "CLI",
      "Framework",
      "Extension contracts",
      "Registry authoring API",
    ],
    Packages: ["@chat-js/thread"],
  };
  for (const [name, labels] of Object.entries(order)) {
    const section = [...sections].find(
      (node) => node.querySelector("summary")?.textContent?.trim() === name
    );
    const items = section?.querySelectorAll(
      ":scope > div > ul > li > a, :scope > div > ul > li > details > summary"
    );
    expect(
      Array.from(items ?? [], (item) => item.textContent?.trim()),
      name
    ).toEqual(labels);
  }
};

const checkActiveSection = (source: Document, page: (typeof pages)[number]) => {
  // The active page must remain discoverable inside collapsed navigation.
  const activeLink = source.querySelector("aside a[aria-current='page']");
  expect(activeLink).not.toBeNull();
  const section = activeLink
    ?.closest("details")
    ?.querySelector("summary")
    ?.textContent?.trim();
  const [category, entry] = page.path.slice("/docs/".length).split("/");
  const isItem = !["overview", "install", "using-plugins", "build"].includes(
    entry
  );
  if (page.path.startsWith("/docs/reference/registry/")) {
    expect(section).toBe("Registry authoring API");
  } else if ("section" in page) {
    expect(section).toBe(page.section);
  } else if (category === "gateways") {
    expect(section).toBe(isItem ? "Providers" : "Gateways");
  } else if (category === "tools") {
    expect(section).toBe(isItem ? "Available tools" : "Tools");
  } else if (category === "plugins") {
    expect(section).toBe(isItem ? "Available plugins" : "Plugins");
  } else if (category === "core") {
    expect(section).toBe("Concepts");
  }
  let ancestor = activeLink?.parentElement;
  while (ancestor) {
    if (ancestor.tagName === "DETAILS") {
      expect(ancestor.hasAttribute("open")).toBe(true);
    }
    ancestor = ancestor.parentElement;
  }
};

const checkAppCards = async (
  source: Document,
  frame: HTMLIFrameElement,
  page: (typeof pages)[number]
) => {
  if (page.name !== "home" && page.name !== "desktop-distribution") {
    return;
  }
  await Promise.all(
    ["chat", "board"].map(async (app) => {
      const icon = source.querySelector<HTMLImageElement>(
        `main a[data-blume-card] img[src="/docs/logo/${app}.svg"]`
      );
      expect(icon).not.toBeNull();
      await icon?.decode();
      expect(icon?.closest("a")?.href.toLowerCase()).toContain(
        page.name === "home" ? `/core/${app}` : `${app}+desktop`
      );
    })
  );
  if (page.name === "desktop-distribution") {
    await source.fonts.ready;
    frame.style.width = "320px";
    const cards = source.querySelectorAll("main [data-blume-card]");
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      const files = card.querySelectorAll("code");
      expect(files).toHaveLength(4);
      let previous: DOMRect | undefined;
      for (const file of files) {
        expect(file.getClientRects(), file.textContent ?? "").toHaveLength(1);
        const row = file.getBoundingClientRect();
        if (previous) {
          expect(row.top).toBeGreaterThan(previous.top);
          expect(row.top - previous.top).toBeLessThan(row.height * 2);
        }
        previous = row;
      }
    }
    frame.style.width = "100vw";
  }
};

for (const page of pages) {
  test(`docs ${page.name}`, async () => {
    document.head.replaceChildren();
    document.body.replaceChildren();
    document.body.style.margin = "0";

    const frame = document.createElement("iframe");
    frame.title = `ChatJS docs: ${page.name}`;
    const loaded = Promise.withResolvers<boolean>();
    frame.addEventListener(
      "load",
      () => {
        loaded.resolve(true);
      },
      { once: true }
    );
    frame.src = page.path;
    frame.style.cssText = "border:0;display:block;height:100vh;width:100vw";
    document.body.append(frame);

    await loaded.promise;

    const source = frame.contentDocument;
    if (!source) {
      throw new Error(`Unable to read ${page.path}`);
    }

    expect(source.querySelector("main")).not.toBeNull();
    checkHeader(source);

    if (["architecture", "composition", "execution"].includes(page.name)) {
      await expect
        .poll(() => source.querySelectorAll("main blume-mermaid svg").length)
        .toBe(1);
    }

    if (page.name === "authentication") {
      const examples = source.querySelectorAll("main pre code");
      expect(examples.length).toBeGreaterThan(0);
      for (const example of examples) {
        expect(example.textContent).not.toContain("```");
      }
    }

    const sections = source.querySelectorAll<HTMLDetailsElement>(
      "[data-blume-nav-tree] > ul > li > details"
    );
    expect(
      [...sections].map((section) =>
        section.querySelector("summary")?.textContent?.trim()
      )
    ).toEqual([
      "Get Started",
      "Concepts",
      "Applications",
      "Agent",
      "Gateways",
      "Tools",
      "Plugins",
      "File Storage",
      "Sandboxes",
      "Registry",
      "Customization",
      "Deployment",
      "Development",
      "Reference",
      "Packages",
    ]);

    await checkAppCards(source, frame, page);

    if (page.name === "home") {
      checkThemeToggle(source);
      checkIntegrationNavigation(sections);

      await Promise.all(
        ["light", "dark"].map(async (theme) => {
          const banner = source.querySelector<HTMLImageElement>(
            `main img[src$="/hero-${theme}.webp"]`
          );
          expect(banner).not.toBeNull();
          await banner?.decode();
          expect(banner?.naturalWidth).toBe(1280);
          expect(banner?.naturalHeight).toBe(640);
        })
      );
      expect(
        source
          .querySelector('meta[property="og:image"]')
          ?.getAttribute("content")
      ).toBe("https://chatjs.dev/docs/images/opengraph-image.jpg");
      const deployment = [...sections].find(
        (section) =>
          section
            .querySelector("summary")
            ?.textContent?.includes("Deployment") === true
      );
      expect(deployment?.open).toBe(false);
      deployment?.querySelector("summary")?.click();
      expect(deployment?.open).toBe(true);
      deployment?.querySelector("summary")?.click();
      expect(deployment?.open).toBe(false);
    }

    checkActiveSection(source, page);

    for (const attribute of source.documentElement.attributes) {
      document.documentElement.setAttribute(attribute.name, attribute.value);
    }
    document.head.innerHTML = source.head.innerHTML;
    document.body.innerHTML = source.body.innerHTML;

    await Promise.all(
      [...document.images].map(
        async (image: Pick<HTMLImageElement, "decode">) => {
          await image.decode().catch(() => {
            // Keep capturing the page when an image fails to decode.
          });
        }
      )
    );
    await document.fonts.ready;
    await capturePage(page.name);
  });
}
