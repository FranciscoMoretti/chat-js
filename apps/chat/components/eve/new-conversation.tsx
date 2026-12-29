"use client";

import React from "react";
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
