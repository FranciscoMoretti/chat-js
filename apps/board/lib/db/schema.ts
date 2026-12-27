import {
  workspaces,
  member,
  organizationInvitation,
} from "../workspace/schema";
import type { InferSelectModel } from "drizzle-orm";
import { pgTable, text } from "drizzle-orm/pg-core";
import { schema as accounts, sessionColumns } from "./auth-schema";
import type { user } from "./auth-schema";

export { eveWorkflowBackend } from "./workflow-schema";
export { account, user, verification } from "./auth-schema";
export type User = InferSelectModel<typeof user>;
export {
  invitation,
  preferences,
  workspaces,
  member,
  organizationInvitation,
  agentBudget,
  boardAgents,
} from "../workspace/schema";
export { boardWriteWindow } from "../workspace/rate-limit-schema";
export {
  channelDetails,
  channelPreferences,
} from "../workspace/channel-schema";

export const session = pgTable("session", {
  ...sessionColumns(),
  activeOrganizationId: text("active_organization_id"),
});

export const schema = {
  ...accounts,
  session,
  organization: workspaces,
  member,
  invitation: organizationInvitation,
};
