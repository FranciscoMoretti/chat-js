"use client";
import { useQuery } from "@tanstack/react-query";
import { useMessageBranchId } from "@/components/chat/chat-navigation";
import { useTRPC } from "@/trpc/react";
import { FileArtifactCard } from "@/chatjs/shared/artifacts/file-artifact-card";

export const WorkspaceReport = () => (
  <p className="text-muted-foreground text-sm">
    Research complete. Report saved in the agent workspace.
  </p>
);
const PublishedReport = ({
  branchId,
  callId,
}: {
  readonly branchId: string;
  readonly callId: string;
}) => {
  const trpc = useTRPC();
  const { data } = useQuery({
    ...trpc.researchReports.get.queryOptions({ branchId, callId }),
    retry: false,
    refetchInterval: (query) =>
      query.state.status !== "error" &&
      query.state.data === null &&
      query.state.dataUpdateCount < 5
        ? 1500
        : false,
  });
  return data ? <FileArtifactCard artifact={data} /> : <WorkspaceReport />;
};
export const ReportFile = ({
  callId,
  messageId,
}: {
  readonly callId: string;
  readonly messageId: string;
}) => {
  const branchId = useMessageBranchId(messageId);
  return branchId === null ? (
    <WorkspaceReport />
  ) : (
    <PublishedReport branchId={branchId} callId={callId} />
  );
};
