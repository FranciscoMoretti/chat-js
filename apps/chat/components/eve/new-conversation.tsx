"use client";

import React from "react";
import { useSearchParams } from "next/navigation";
import { z } from "zod";
import { NewChatContext } from "./eve-logical-context";
import { EveComposer } from "./eve-composer";
import { NewConversationView } from "./new-conversation-view";
import { useNewConversation } from "./use-new-conversation";

export const NewConversation = (
  props: Parameters<typeof useNewConversation>[0]
): React.JSX.Element => {
  const [, startEventAction] = React.useTransition();
  const { composer, contextual, submission } = useNewConversation(props);
  return (
    <NewConversationView
      inlineRecovery
      contextual={contextual}
      submission={submission}
      composer={
        <EveComposer
          {...composer}
          onSubmit={() => {
            // Invoke synchronously so duplicate events see the submission lock.
            const completion = submission.submit();
            startEventAction(async () => {
              await completion;
            });
          }}
        />
      }
    />
  );
};

export const HomeConversation = ({
  ownerId,
}: {
  readonly ownerId: string;
}): React.JSX.Element => {
  const navigation = React.useContext(NewChatContext);
  const draftId = z.uuid().safeParse(useSearchParams().get("draft")).data;
  return (
    <NewConversation
      key={`${ownerId}:${draftId ?? "home"}:${navigation.revision}`}
      ownerId={ownerId}
      draftId={draftId}
    />
  );
};
