import { authorizeBoard } from "./access";

// The Board SDK stream outlives the HTTP request's initial access decision.
// Check each delivery so a revoked session cannot keep reading the workspace.
export const workspaceEvents = (
  request: Request,
  body: ReadableStream<Uint8Array>
) =>
  body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      async transform(chunk, controller) {
        const access = await authorizeBoard(request);
        if (access instanceof Response) {
          controller.terminate();
          return;
        }
        controller.enqueue(chunk);
      },
    })
  );
