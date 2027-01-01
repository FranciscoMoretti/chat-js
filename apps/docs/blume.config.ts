import { boardMark, chatMark, markSvg } from "@chatjs/brand/identity";
import { githubSponsorsUrl, sponsors } from "@chatjs/brand/sponsors";
import { defineConfig } from "blume";

const contentSections = [
  "cli",
  "development",
  "core",
  "customization",
  "deployment",
  "plugins",
  "gateways",
  "reference",
  "registry",
  "sandboxes",
  "tools",
  "storage",
] as const;

export default defineConfig({
  ai: {
    // Publish monorepo agent skills at /.well-known/agent-skills/
    skills: "../../.agents/skills",
    // WebMCP in-page tools (search_docs / get_page / list_pages) — on by default
    webmcp: true,
  },
  content: {
    include: [
      "*.mdx",
      ...contentSections.map((section) => `${section}/**/*.mdx`),
    ],
    root: ".",
  },
  dateFormat: { dateStyle: "medium" },
  deployment: {
    base: "/docs",
    site: "https://chatjs.dev",
  },
  description:
    "Create a ChatJS app, configure its EVE agent, install tools and plugins, and deploy the web or desktop application.",
  github: {
    dir: "apps/docs",
    owner: "FranciscoMoretti",
    repo: "chat-js",
  },
  lastModified: true,
  logo: {
    href: "https://www.chatjs.dev/",
    image: {
      alt: "ChatJS",
      dark: "/logo/dark.svg",
      light: "/logo/light.svg",
    },
    text: "",
  },
  navigation: {
    featured: [
      {
        href: "https://chat.chatjs.dev",
        icon: markSvg("currentColor", chatMark.compactPath),
        label: "Chat",
      },
      {
        href: "https://board.chatjs.dev",
        icon: markSvg("currentColor", boardMark.compactPath),
        label: "Board",
      },
      {
        href: "https://x.com/franmoretti_",
        label: "X",
      },
      {
        href: githubSponsorsUrl,
        icon: "heart",
        label: "Sponsor ChatJS",
      },
      ...sponsors.flatMap(({ github, name, tier, website }) =>
        tier === "featured"
          ? [
              {
                href: website ?? `https://github.com/${github}`,
                label: `${name} (sponsor)`,
              },
            ]
          : []
      ),
    ],
    sidebar: {
      display: "group",
      items: [
        {
          label: "Get Started",
          icon: "rocket",
          collapsed: true,
          items: ["/", "/quickstart", "/project-structure", "/changelog"],
        },
        {
          label: "Concepts",
          icon: "book-open",
          collapsed: true,
          items: [
            "/core/architecture",
            "/core/applications-and-agents",
            "/core/composition",
            "/core/configuration",
            "/core/source-ownership",
            "/core/data-and-persistence",
            "/core/authentication",
          ],
        },
        {
          label: "Applications",
          icon: "layout-grid",
          collapsed: false,
          items: [
            {
              label: "Chat",
              collapsed: true,
              items: [
                { label: "Overview", root: "/core/chat" },
                "/core/conversations",
                "/core/execution",
                "/core/model-selection",
                "/core/tool-selection",
              ],
            },
            {
              label: "Board",
              collapsed: true,
              items: [
                { label: "Overview", root: "/core/board" },
                "/core/board-threads",
                "/core/board-tasks",
              ],
            },
          ],
        },
        {
          label: "Agent",
          icon: "brain",
          collapsed: true,
          items: [
            "/core/agent",
            "/core/channels",
            "/customization/models",
            "/core/reasoning",
            "/customization/prompts",
            "/core/tool-calls",
            "/core/evaluations",
          ],
        },
        {
          label: "Gateways",
          icon: "network",
          collapsed: true,
          items: [
            { label: "Overview", root: "/gateways/overview" },
            {
              label: "Providers",
              collapsed: true,
              items: [
                "/gateways/vercel",
                "/gateways/openrouter",
                "/gateways/openai",
                "/gateways/openai-compatible",
                "/gateways/litellm",
              ],
            },
            "/gateways/build",
          ],
        },
        {
          label: "Tools",
          icon: "wrench",
          collapsed: true,
          items: [
            { label: "Overview", root: "/tools/overview" },
            "/tools/install",
            {
              label: "Available tools",
              collapsed: true,
              items: [
                "/tools/web-search",
                "/tools/deep-research",
                "/tools/code-execution",
                "/tools/generate-image",
                "/tools/generate-video",
                "/tools/canvas",
              ],
            },
            "/tools/rendering",
            "/tools/build",
          ],
        },
        {
          label: "Plugins",
          icon: "plug",
          collapsed: true,
          items: [
            { label: "Overview", root: "/plugins/overview" },
            "/plugins/using-plugins",
            {
              label: "Available plugins",
              collapsed: true,
              items: [
                "/plugins/ai-titles",
                "/plugins/attachments",
                "/plugins/board-threads",
                "/plugins/credits",
                "/plugins/desktop",
                "/plugins/feedback",
                "/plugins/followup-suggestions",
                "/plugins/guest-chat",
                "/plugins/mcp",
                "/plugins/model-picker",
                "/plugins/model-preferences",
                "/plugins/multi-agent",
                "/plugins/parallel-responses",
                "/plugins/projects",
                "/plugins/search",
                "/plugins/sharing",
              ],
            },
            "/plugins/build",
          ],
        },
        {
          label: "File Storage",
          icon: "hard-drive",
          collapsed: true,
          items: [
            { label: "Overview", root: "/storage" },
            { label: "Providers", root: "/storage/providers" },
            "/storage/build",
          ],
        },
        {
          label: "Sandboxes",
          icon: "box",
          collapsed: true,
          items: [
            { label: "Overview", root: "/sandboxes" },
            { label: "Providers", root: "/sandboxes/providers" },
            "/sandboxes/build",
          ],
        },
        {
          label: "Registry",
          icon: "package",
          collapsed: true,
          items: [
            "/registry",
            "/registry/installation",
            "/registry/namespaces",
            "/registry/create",
            "/registry/publish",
            "/registry/manual",
          ],
        },
        {
          label: "Customization",
          icon: "palette",
          collapsed: true,
          items: [
            "/customization/authentication",
            "/customization/theming",
            "/customization/fonts",
            "/customization/branding",
            "/core/syntax-highlighting",
            "/customization/chat-layout",
            "/customization/component-registries",
            "/customization/integrations",
          ],
        },
        {
          label: "Deployment",
          icon: "cloud",
          collapsed: true,
          items: [
            "/deployment",
            "/deployment/board",
            {
              label: "Hosting",
              icon: "server",
              collapsed: true,
              items: [
                "/deployment/vercel",
                "/deployment/floo",
                "/deployment/docker",
                "/deployment/self-hosted",
              ],
            },
            "/reference/database",
            "/deployment/desktop",
          ],
        },
        {
          label: "Development",
          icon: "terminal",
          collapsed: true,
          items: ["/development/testing", "/development/local-sign-in"],
        },
        {
          label: "Reference",
          icon: "file-text",
          collapsed: true,
          items: [
            {
              label: "CLI",
              collapsed: true,
              items: [
                { label: "Overview", root: "/cli" },
                "/cli/create",
                "/cli/add",
                "/cli/remove",
                "/cli/status",
                "/cli/sync",
                "/cli/config",
                "/cli/setup",
              ],
            },
            {
              label: "Framework",
              collapsed: true,
              items: [
                "/reference/file-conventions",
                "/reference/config",
                "/reference/env-vars",
                "/reference/routing",
              ],
            },
            {
              label: "Extension contracts",
              collapsed: true,
              items: [
                "/reference/plugin-api",
                "/reference/slots/client",
                "/reference/slots/server",
                "/reference/slots/worker",
                "/reference/application-apis",
                "/reference/tool-runtime",
              ],
            },
            {
              label: "Registry authoring API",
              collapsed: true,
              items: [
                "/reference/registry/gateway",
                "/reference/registry/tool",
                "/reference/registry/plugin",
                "/reference/registry/sandbox",
              ],
            },
          ],
        },
        {
          label: "Packages",
          icon: "package",
          collapsed: true,
          items: [{ label: "@chat-js/thread", root: "/threads" }],
        },
      ],
    },
  },
  redirects: [
    { from: "/cookbook/chat-layout", to: "/customization/chat-layout" },
    {
      from: "/cookbook/component-registries",
      to: "/customization/component-registries",
    },
    {
      from: "/cookbook/customize-integrations",
      to: "/customization/integrations",
    },
    { from: "/cookbook/tool-part", to: "/tools/rendering" },
    { from: "/cookbook/explicit-tool-selection", to: "/core/tool-selection" },
    { from: "/cookbook/dev-auth-bypass", to: "/development/local-sign-in" },
    { from: "/reference/testing", to: "/development/testing" },
    { from: "/reference/evaluations", to: "/core/evaluations" },
    { from: "/reference/registry/manual", to: "/registry/manual" },
    { from: "/cookbook", to: "/development/testing" },
    { from: "/reference/standalone/resumable-streams", to: "/core/execution" },
    {
      from: "/reference/standalone/stop-resumable-streams",
      to: "/core/execution",
    },

    { from: "/gateways/custom", to: "/gateways/build" },
    { from: "/tools/authoring", to: "/tools/build" },
    { from: "/plugins/create-plugin", to: "/plugins/build" },
    { from: "/storage/custom", to: "/storage/build" },
    { from: "/deployment/sandboxes", to: "/sandboxes" },
    { from: "/registry/third-party", to: "/registry/publish" },
    {
      from: "/registry/authoring",
      to: "https://github.com/FranciscoMoretti/chat-js/blob/main/docs/maintainers/registry-authoring.md",
    },
    {
      from: "/registry/testing",
      to: "https://github.com/FranciscoMoretti/chat-js/blob/main/docs/maintainers/registry-testing.md",
    },
    {
      from: "/registry/validation",
      to: "https://github.com/FranciscoMoretti/chat-js/blob/main/docs/maintainers/registry-validation.md",
    },
    {
      from: "/registry/mirror",
      to: "https://github.com/FranciscoMoretti/chat-js/blob/main/docs/maintainers/registry-mirror.md",
    },
    {
      from: "/reference/desktop-releases",
      to: "https://github.com/FranciscoMoretti/chat-js/blob/main/docs/maintainers/desktop-releases.md",
    },
    {
      from: "/cookbook/git-worktrees",
      to: "https://github.com/FranciscoMoretti/chat-js/blob/main/docs/maintainers/git-worktrees.md",
    },
    {
      from: "/cookbook/neon-branching",
      to: "https://github.com/FranciscoMoretti/chat-js/blob/main/docs/maintainers/neon-branching.md",
    },
    { from: "/core/plugins", to: "/plugins/using-plugins" },
    { from: "/cookbook/create-plugin", to: "/plugins/build" },
    { from: "/core/branching", to: "/core/conversations" },
    { from: "/core/parallel-responses", to: "/core/conversations" },
    { from: "/core/multi-model", to: "/customization/models" },
    { from: "/cookbook/auto-updating-models", to: "/customization/models" },
    { from: "/cookbook/next-chat-transition", to: "/core/execution" },
    {
      from: "/cookbook/follow-up-questions",
      to: "/plugins/followup-suggestions",
    },
    { from: "/cookbook/credit-tracking", to: "/plugins/credits" },
    {
      from: "/cookbook/resumable-streams",
      to: "/core/execution",
    },
    {
      from: "/cookbook/stop-resumable-streams",
      to: "/core/execution",
    },
    { from: "/platforms/web", to: "/deployment" },
    { from: "/platforms/desktop", to: "/deployment/desktop" },
    { from: "/reference/cli", to: "/cli" },

    { from: "/features/overview", to: "/" },
    { from: "/features/web-search", to: "/tools/web-search" },
    { from: "/features/deep-research", to: "/tools/deep-research" },
    { from: "/features/code-execution", to: "/tools/code-execution" },
    { from: "/features/canvas", to: "/tools/canvas" },
    { from: "/features/reasoning", to: "/core/reasoning" },
    { from: "/features/branching", to: "/core/conversations" },
    { from: "/features/parallel-responses", to: "/core/conversations" },
    { from: "/features/url-retrieval", to: "/tools/web-search" },
    { from: "/features/image-generation", to: "/tools/generate-image" },
    { from: "/features/video-generation", to: "/tools/generate-video" },
    { from: "/features/attachments", to: "/plugins/attachments" },
    { from: "/features/mcp", to: "/plugins/mcp" },
    { from: "/features/sharing", to: "/plugins/sharing" },
    { from: "/plugins/authoring", to: "/plugins/build" },
    { from: "/plugins/integration-points", to: "/reference/plugin-api" },
    { from: "/features/projects", to: "/plugins/projects" },
    {
      from: "/features/follow-up-suggestions",
      to: "/plugins/followup-suggestions",
    },
    { from: "/core/use-thread", to: "/threads" },
    { from: "/core/file-storage", to: "/storage" },
    { from: "/core/registry", to: "/registry" },
    { from: "/core/tool-registry", to: "/tools/overview" },
    { from: "/cookbook/add-tools", to: "/tools/install" },
    { from: "/cookbook/tools", to: "/tools/build" },
  ],
  search: {
    popular: [
      { href: "/quickstart", icon: "rocket", label: "Quickstart" },
      { href: "/core/configuration", icon: "settings", label: "Configuration" },
      { href: "/plugins/overview", icon: "plug", label: "Plugins" },
      { href: "/deployment/vercel", icon: "cloud", label: "Deploy to Vercel" },
      {
        href: "/reference/file-conventions",
        icon: "book-open",
        label: "File conventions",
      },
      { href: "/cli", icon: "terminal", label: "CLI" },
    ],
  },
  seo: {
    og: {
      description:
        "Build and deploy Chat, Board or a standalone EVE agent with ChatJS.",
      site: "ChatJS",
      logo: "/logo/dark.svg",
      palette: {
        accent: "#e8e8df",
        background: "#0b0b0a",
        foreground: "#e8e8df",
        muted: "#acac9f",
        border: "#404039",
      },
    },
    x: {
      creator: "@franmoretti_",
      handle: "@franmoretti_",
    },
  },
  theme: {
    accent: { dark: "#fafafa", light: "#171717" },
    background: { dark: "#0a0a0a", light: "#ffffff" },
    radius: "md",
  },
  title: "ChatJS Documentation",
});
