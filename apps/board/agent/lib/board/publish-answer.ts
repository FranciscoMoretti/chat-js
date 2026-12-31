import { start } from "eve/workflow/api";
import type { BoardAnswer } from "../../../lib/board/publish-text";
import { publishAnswerWorkflow } from "./publish-workflow";

export const publishBoardAnswer = async (answer: BoardAnswer) => {
  // eve dev runs the agent in-process without compiling standalone workflows.
  if (process.env.NODE_ENV === "development") {
    const { writeAnswer } = await import("../../../lib/board/publish-text");
    await writeAnswer(answer);
    return;
  }
  await start(publishAnswerWorkflow, [answer]);
};
