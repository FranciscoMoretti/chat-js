import { z } from "zod";

export const maxReportCharacters = 72_000;

const report = z.object({
  kind: z.literal("chatjs.tool-result"),
  version: z.literal(1),
  status: z.literal("success"),
  output: z.object({
    format: z.literal("report"),
    mediaType: z.literal("text/markdown"),
    title: z.string(),
    callId: z.string().min(1),
    path: z.string(),
  }),
});

export interface ReportCall {
  callId: string;
  outcome: string;
  output: unknown;
  getSandbox: () => PromiseLike<{
    resolvePath: (path: string) => string;
    readTextFile: (input: { path: string }) => PromiseLike<string | null>;
  }>;
}

export const reportKey = (destination: string, callId: string) =>
  JSON.stringify(["report", destination, callId]);

// Accepted means the destination took responsibility for delivery. Board may
// still be posting replies in a workflow. Never retry the research operation.
type Publication =
  | "skipped"
  | "rejected"
  | "unconfigured"
  | "missing"
  | "too-large"
  | "accepted";

type Access = "allowed" | "rejected" | "unconfigured";

export const publishReport = async (
  input: ReportCall,
  destination: {
    access: () => Access | Promise<Access>;
    send: (markdown: string) => Promise<void>;
  }
): Promise<Publication> => {
  if (input.outcome !== "completed") {
    return "skipped";
  }
  const result = report.safeParse(input.output);
  if (!result.success) {
    return "skipped";
  }
  const { output } = result.data;
  if (output.callId !== input.callId) {
    return "rejected";
  }
  const access = await destination.access();
  if (access !== "allowed") {
    return access;
  }
  const sandbox = await input.getSandbox();
  const path = sandbox.resolvePath(
    `reports/run-${encodeURIComponent(input.callId)}/report.md`
  );
  if (path !== output.path) {
    return "rejected";
  }
  const text = await sandbox.readTextFile({ path });
  if (text === null || !text.trim()) {
    return "missing";
  }
  if (text.length > maxReportCharacters) {
    return "too-large";
  }
  await destination.send(text);
  return "accepted";
};

// The completed answer and native report survive publication failures.
export const observePublication = async (
  callId: string,
  publication: Promise<Publication>
): Promise<void> => {
  try {
    const outcome = await publication;
    if (
      outcome === "rejected" ||
      outcome === "missing" ||
      outcome === "too-large"
    ) {
      console.warn("Report publication skipped", { callId, outcome });
    }
  } catch {
    console.warn("Report publication failed", { callId });
  }
};
