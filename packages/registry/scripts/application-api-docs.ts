import { existsSync } from "node:fs";
import { nextHost } from "../../web/next-host";
import {
  applicationContracts,
  databaseContracts,
  boardContracts,
  toolContracts,
} from "../src/ownership-policy";

// Assign each supported import to one place in the reference. Keep help text
// in the docs and avoid a second list of supported symbols.
const sections = [
  [
    "Conversation access",
    /^lib\/db\/|\/(?:owned-snapshot|shared-transcript)\./u,
  ],
  ["Creation and recovery", /^lib\/conversations\//u],
  ["Models and accounting", /(?:\/model-|\/gateways\/models\.)/u],
  ["Files and attachments", /\/(?:file-storage|draft|upload-attachment)\./u],
  ["Sessions and tools", /^lib\/eve\//u],
  ["Board client requests", /^lib\/workspace\/url\./u],
  ["Board server access", /^(?:lib\/workspace|agent\/lib)\//u],
  ["Configuration", /^lib\//u],
  ["Server and client requests", /^(?:trpc|providers)\//u],
  ["Navigation and components", /^components\//u],
  ["Slot modules", /^integrations\//u],
] as const;
export const renderApplicationIndex = async (page: string) => {
  const shared = await nextHost();
  const rows = new Map<string, string[]>();
  for (const [file, names] of Object.entries({
    ...applicationContracts,
    ...boardContracts,
    ...toolContracts,
  }).toSorted(([a], [b]) => a.localeCompare(b, "en"))) {
    const section = sections.find(([, pattern]) => pattern.test(file))?.[0];
    if (section === undefined) {
      throw new Error(`Choose an API reference section for ${file}`);
    }
    const entries = rows.get(section) ?? [];
    const modulePath = file.replace(/\.tsx?$/u, "");
    // A shared API can have separate implementations in the two applications.
    const inBoard =
      shared.has(file) ||
      existsSync(new URL(`../../../apps/board/${file}`, import.meta.url));
    let access = inBoard ? "Chat and Board" : "Chat";
    if (Object.hasOwn(toolContracts, file)) {
      access = "Chat tools";
    } else if (Object.hasOwn(boardContracts, file)) {
      access = "Board";
    }
    entries.push(
      `| \`@/${modulePath}\` | ${access} | ${names.map((name) => `\`${name}\``).join(", ")} |`
    );
    rows.set(section, entries);
  }
  const storage = [
    "## Plugin storage",
    "",
    "| Import from | Starter | Named exports |",
    "| --- | --- | --- |",
  ];
  for (const app of ["chat", "board"] as const) {
    for (const [file, names] of Object.entries(databaseContracts(app))) {
      const modulePath = file.replace(/\.ts$/u, "");
      storage.push(
        `| \`@/${modulePath}\` | ${app === "chat" ? "Chat" : "Board"} | ${names.map((name) => `\`${name}\``).join(", ")} |`
      );
    }
  }
  const start = page.indexOf("## Conversation access");
  if (start === -1) {
    throw new Error("Missing application API index");
  }
  return `${
    page.slice(0, start) +
    [
      ...sections.map(([heading]) =>
        [
          `## ${heading}`,
          "",
          "| Import from | Starter | Named exports |",
          "| --- | --- | --- |",
          ...(rows.get(heading) ?? []),
        ].join("\n")
      ),
      storage.join("\n"),
    ].join("\n\n")
  }\n`;
};
