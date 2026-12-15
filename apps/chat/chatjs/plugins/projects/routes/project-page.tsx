import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import React, { Suspense } from "react";
import { z } from "zod";

import { InternalLink } from "@/components/internal-link";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
} from "@/components/ui/empty";
import {
  ConversationHome,
  ProjectRecovery,
} from "@/chatjs/plugins/projects/routes/conversation-home";
import { ProjectControls } from "../ui/project-controls";
import { auth } from "@/lib/auth";
import { getProjectById } from "@/chatjs/plugins/projects/db/project-queries";

const ProjectContent = async ({
  params,
}: {
  readonly params: Readonly<
    Promise<{
      readonly projectId: string;
    }>
  >;
}): Promise<React.JSX.Element> => {
  const { projectId } = await params;
  if (!z.uuid().safeParse(projectId).success) {
    notFound();
  }
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    redirect("/login");
  }
  const project = await getProjectById({ id: projectId });
  if (project === undefined || project.userId !== session.user.id) {
    return (
      <div className="space-y-4 p-4">
        <h1 className="text-xl font-semibold">Project unavailable</h1>
        <ProjectRecovery
          missingRequestMessage="This project may have been deleted, or your account may not have access."
          ownerId={session.user.id}
          input={{ projectId }}
        />
        <InternalLink
          className={buttonVariants({ variant: "outline" })}
          href="/"
        >
          Back to chats
        </InternalLink>
      </div>
    );
  }
  return (
    <ConversationHome
      ownerId={session.user.id}
      input={{ projectId }}
      empty={
        <Empty className="border p-6">
          <EmptyHeader>
            <EmptyTitle>No chats in this project</EmptyTitle>
            <EmptyDescription>
              Start a chat to keep conversations organized and re-use project
              knowledge.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      }
    >
      <ProjectControls initialProject={project} />
    </ConversationHome>
  );
};

const ProjectPageRoute = (
  props: Parameters<typeof ProjectContent>[0]
): React.JSX.Element => (
  <Suspense
    fallback={
      <div className="text-muted-foreground p-4 text-sm">Loading project…</div>
    }
  >
    <ProjectContent {...props} />
  </Suspense>
);
export default ProjectPageRoute;
