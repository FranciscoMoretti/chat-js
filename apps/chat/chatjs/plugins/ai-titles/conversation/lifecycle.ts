import type { ChatServerIntegration } from "@/chatjs/core/chat/contracts";

import { suggestTitle } from "../generate-title";

export default { afterCreate: suggestTitle } satisfies ChatServerIntegration;
