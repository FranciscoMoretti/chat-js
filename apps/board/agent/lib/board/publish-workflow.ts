import { FatalError, getStepMetadata, RetryableError } from "eve/workflow";
import type { BoardAnswer } from "../../../lib/board/publish-text";

// oxlint-disable-next-line eslint/func-style -- EVE workflow and step directives require function declarations.
async function postAnswer(answer: BoardAnswer) {
  "use step";
  const { writeAnswer } = await import("../../../lib/board/publish-text");
  try {
    await writeAnswer(answer);
  } catch (error) {
    const status =
      error instanceof Error && "status" in error ? error.status : undefined;
    if (
      typeof status === "number" &&
      status >= 400 &&
      status < 500 &&
      status !== 408 &&
      status !== 429
    ) {
      throw new FatalError(`Board refused the answer (HTTP ${status}).`);
    }
    throw new RetryableError(
      error instanceof Error
        ? error.message
        : "Board answer publication failed",
      {
        retryAfter: 1000 * 2 ** (getStepMetadata().attempt - 1),
      }
    );
  }
}

/** Persist the answer and its destination before the first Board write. */
// oxlint-disable-next-line eslint/func-style -- EVE workflow and step directives require function declarations.
export async function publishAnswerWorkflow(answer: BoardAnswer) {
  "use workflow";
  await postAnswer(answer);
}
