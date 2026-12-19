import React from "react";
import { listConversationHistory } from "@/lib/db/conversation-history";
import { projectCreationScope } from "@/lib/conversations/project-creation";
import { ConversationRecovery } from "@/components/eve/conversation-recovery";
import { ConversationWorkspace } from "./conversation-workspace";

interface ConversationLocation {
  readonly ownerId: string;
  readonly input: Readonly<{ projectId?: string }>;
}

/** Keep the initial page, subsequent pages and new conversations in the same location. */
export const ConversationHome = async ({
  ownerId,
  input,
  children,
  empty,
}: ConversationLocation & {
  readonly children: React.ReactNode;
  readonly empty: React.ReactNode;
}): Promise<React.JSX.Element> => {
  const initialPage = await listConversationHistory(ownerId, input.projectId);
  return (
    <ConversationWorkspace
      key={`${ownerId}:${input.projectId ?? ""}`}
      ownerId={ownerId}
      creationInput={input}
      initialPage={initialPage}
      empty={empty}
    >
      {children}
    </ConversationWorkspace>
  );
};

export const ProjectRecovery = ({
  ownerId,
  input,
  missingRequestMessage,
}: ConversationLocation & {
  readonly missingRequestMessage: string;
}): React.JSX.Element => {
  const context = projectCreationScope(input);
  return (
    <ConversationRecovery
      firstMessage=""
      ownerId={ownerId}
      missingRequestMessage={missingRequestMessage}
      scope={context ? { context } : undefined}
    />
  );
};
