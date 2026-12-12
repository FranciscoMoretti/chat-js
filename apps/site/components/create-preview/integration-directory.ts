// The EVE registry and directory have different coverage. Only link verified
// listings. Unknown items keep the documentation supplied by their registry.
// Source: https://eve.dev/integrations (2026-12-12)
const slugs = new Map([
  ["channel/web", "eve"],
  ["channel/linear", "linear-agent"],
  ["channel/photon-imessage", "photon"],
  ["instrumentation/datadog", "datadog-instrumentation"],
  ["instrumentation/honeycomb", "honeycomb-instrumentation"],
  ["instrumentation/sentry", "sentry-instrumentation"],
  ["instrumentation/posthog", "posthog-instrumentation"],
]);

const directory = new Map<string, { url: string; badges: readonly string[] }>();
const register = (category: string, names: string[], badges: string[] = []) => {
  for (const name of names) {
    const id = `${category}/${name}`;
    directory.set(id, {
      url: `https://eve.dev/integrations/${slugs.get(id) ?? name}`,
      badges,
    });
  }
};

register("channel", [
  "discord",
  "github",
  "linear",
  "slack",
  "teams",
  "telegram",
  "twilio",
  "web",
]);
register("channel", ["linq", "photon-imessage"], ["First-party"]);
register(
  "channel",
  [
    "blooio",
    "chat-sdk-agentphone",
    "chat-sdk-beeper",
    "chat-sdk-dial",
    "chat-sdk-inkbox",
    "chat-sdk-kapso",
    "chat-sdk-lark",
    "chat-sdk-liveblocks",
    "chat-sdk-novu",
    "chat-sdk-resend",
    "chat-sdk-sendblue",
    "chat-sdk-velt",
    "chat-sdk-zernio",
  ],
  ["Provider official"]
);
register(
  "channel",
  [
    "chat-sdk-gchat",
    "chat-sdk-gmail",
    "chat-sdk-messenger",
    "chat-sdk-whatsapp",
    "chat-sdk-x",
  ],
  ["Chat SDK"]
);
register("extension", [
  "agent-browser",
  "agent-desktop",
  "blitzreels",
  "board",
  "browserbase",
  "code",
  "github-tools",
  "jetty",
  "kernel",
  "link",
  "nimble",
  "sanity-context",
  "self-improvement",
]);
register("memory", [
  "arcana",
  "claude-mem",
  "file",
  "hindsight",
  "memanto",
  "memco",
  "supermemory",
  "upstash-agentkit",
]);
register(
  "connection",
  [
    "agentcard",
    "airtable",
    "attio",
    "bitly",
    "brex",
    "brightdata",
    "browser-use",
    "candid",
    "clickhouse",
    "cloudflare",
    "cloudinary",
    "coda",
    "context",
    "context7",
    "datadog",
    "dataforseo",
    "egnyte",
    "embat",
    "exa",
    "firecrawl",
    "fireflies",
    "flora",
    "gitlab",
    "honeycomb",
    "hugging-face",
    "incident-io",
    "inkbox",
    "jira",
    "linear",
    "local-falcon",
    "make",
    "manufact",
    "mem0",
    "miro",
    "mixpanel",
    "natural",
    "neon",
    "netlify",
    "oreilly",
    "planetscale",
    "posthog",
    "postman",
    "razorpay",
    "resend",
    "sanity",
    "sent",
    "sentry",
    "shopify",
    "similarweb",
    "stacktree",
    "stripe",
    "supabase",
    "tavily",
    "ticket-tailor",
    "ticktick",
    "tinybird",
    "tinyfish",
    "todoist",
    "upstash",
    "vercel",
    "waydock",
    "webflow",
    "wix",
    "zapier",
    "zomato",
  ],
  ["MCP"]
);
register("connection", ["notion"], ["MCP", "OpenAPI"]);
register("instrumentation", [
  "arize",
  "braintrust",
  "datadog",
  "honeycomb",
  "jaeger",
  "oodle",
  "posthog",
  "raindrop",
  "sentry",
]);

export const directoryEntry = (id: string) => directory.get(id);
