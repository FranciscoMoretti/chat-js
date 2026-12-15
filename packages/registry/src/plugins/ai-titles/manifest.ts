import { definePluginItem } from "../define-item";

export const aiTitlesItem = definePluginItem({
  name: "ai-titles",
  dependencies: ["drizzle-orm"],
  description: "Automatically name new chats with AI",
});
