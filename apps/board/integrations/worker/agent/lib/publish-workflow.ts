import { FatalError, getStepMetadata, RetryableError } from "eve/workflow";
import type { BoardAnswer } from "./publish-text";

/** Persist the answer and its destination before the first Board write. */
export async function publishAnswerWorkflow(answer: BoardAnswer) {
  "use workflow";
  await postAnswer(answer);
}

async function postAnswer(answer: BoardAnswer) {
  "use step";
  const { writeAnswer } = await import("./publish-text");
  try {
    await writeAnswer(answer);
  } catch (error) {
    const status = error instanceof Error && "status" in error ? error.status : undefined;
    if (typeof status === "number" && status >= 400 && status < 500 && status !== 408 && status !== 429) {
      throw new FatalError(`Board refused the answer (HTTP ${status}).`);
    }
    throw new RetryableError(error instanceof Error ? error.message : "Board answer publication failed", {
      retryAfter: 1000 * 2 ** (getStepMetadata().attempt - 1),
    });
  }
}
