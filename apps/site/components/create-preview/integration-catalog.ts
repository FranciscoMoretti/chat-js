import {
  eveCompositionIssue,
  selectedCapability,
} from "../../../../packages/registry/eve-catalog";
import type { EveCatalogItem } from "../../../../packages/registry/eve-catalog";
import {
  projectChannelIds,
  projectChannelCredentials,
} from "../../../../packages/registry/project-channels";
import type { ProjectChannelId } from "../../../../packages/registry/project-channels";
import { directoryEntry } from "./integration-directory";

const templates = {
  slack: {
    title: "Slack",
    description: "Reply to mentions and direct messages in Slack.",
  },
  teams: {
    title: "Microsoft Teams",
    description: "Respond to personal messages and mentions in Teams.",
  },
  whatsapp: {
    title: "WhatsApp",
    description:
      "Receive and reply to WhatsApp Business messages through the Chat SDK.",
  },
} satisfies Record<ProjectChannelId, { title: string; description: string }>;

// A starter channel has its own installer. Its display identity may still come
// from EVE. Never rewrite the ID in an imported native EVE selection.
const templateId = (id: string) =>
  projectChannelIds.find((name) => id === `channel/${name}`);
const registryId = (id: string) =>
  id === "channel/whatsapp" ? "channel/chat-sdk-whatsapp" : id;

export const channelDirectory = (
  catalog: readonly EveCatalogItem[],
  selected: ReadonlySet<string>
) => {
  const known = new Map<string, EveCatalogItem>();
  for (const name of projectChannelIds) {
    const id = `channel/${name}`;
    const source = registryId(id);
    if (source !== id && selected.has(source) && !selected.has(id)) {
      continue;
    }
    const item = catalog.find((entry) => entry.id === source);
    const template = templates[name];
    known.set(id, {
      ...selectedCapability(id),
      ...item,
      id,
      category: "channel",
      title: template.title,
      description:
        item && item.description.trim() !== ""
          ? item.description
          : template.description,
      environment: [...projectChannelCredentials[name]],
      setup: name !== "whatsapp",
      source: "ChatJS",
    });
  }
  for (const item of catalog) {
    if (
      item.category === "channel" &&
      !known.has(item.id) &&
      (selected.has(item.id) ||
        (eveCompositionIssue(item.id) === undefined &&
          item.id !== "channel/chat-sdk-whatsapp"))
    ) {
      known.set(item.id, item);
    }
  }
  for (const id of selected) {
    if (id.startsWith("channel/") && !known.has(id)) {
      known.set(id, {
        ...selectedCapability(id),
        category: "channel",
        title: id.slice("channel/".length),
      });
    }
  }
  return [...known.values()];
};

export const integrationInfo = (item: EveCatalogItem) => {
  const visualId = registryId(item.id);
  const entry = directoryEntry(visualId);
  const template = templateId(item.id);
  let setup: string | undefined;
  if (template === "whatsapp") {
    setup = "Configure the Meta webhook and Redis in CHANNELS.md.";
  } else if (template) {
    setup =
      "Use managed credentials or configure the webhook and keys in CHANNELS.md.";
  } else if (item.setupMethod === "connect") {
    setup =
      "Authorize the provider with EVE’s guided connection setup after installation.";
  } else if (item.setup) {
    setup = "Complete guided setup with EVE after installation.";
  } else if (item.environment.length > 0) {
    setup = "Configure the provider environment variables after installation.";
  }
  return {
    visualId,
    badges: entry?.badges ?? [],
    docs: entry?.url ?? item.docs,
    setup,
    template,
  };
};

export const matchesIntegration = (
  item: { title: string; description?: string; id?: string },
  query: string
) => {
  const entry =
    item.id === undefined ? undefined : directoryEntry(registryId(item.id));
  return [item.title, item.description, item.id, ...(entry?.badges ?? [])]
    .join(" ")
    .toLowerCase()
    .includes(query.trim().toLowerCase());
};
