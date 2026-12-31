import { definePluginItem } from "../../../authoring";

export default definePluginItem({
  title: "Board threads",
  description:
    "Answer mentions from a separate Board app using this worker. Text replies with no tools by default.",
  registryDependencies: ["@chatjs/board-thread-channel"],
  requiresApp: "chat",
  sessionAuthenticator: "chatjs-board-threads",
});
