import { FatalError, getStepMetadata, RetryableError } from "eve/workflow";
import { publishBoardText } from "./publish-text";

interface BoardAnswer {
  sessionId: string;
  turnId: string;
  thread: string;
  text: string;
  label?: "Report";
}

/** EVE persists the answer and its destination before the first Board write. */
export const publishBoardAnswer = async (answer: BoardAnswer) => {
  "use workflow";
  await postAnswer(answer);
};

const postAnswer = async (answer: BoardAnswer) => {
  "use step";
  const { factoryClient } = await import("../../lib/board/board-client");
  const { agentBoard } = await import("./vb-tool");
  const board = agentBoard(factoryClient);
  try {
    await publishBoardText({
      ...answer,
      reply: async (thread, message) => await board.reply(thread, message),
    });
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
};
