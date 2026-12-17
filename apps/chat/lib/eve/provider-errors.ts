import { APICallError } from "ai";
import type { LanguageModelMiddleware } from "ai";

// EVE logs the full provider error, including its causes and any request body.
// Rebuild from safe fields before EVE sees it. Keep AI SDK retry semantics.
const providerFailure = (error: unknown) => {
  if (error instanceof Error && error.name === "AbortError") {
    return new DOMException("Model request aborted", "AbortError");
  }
  const message = "Model provider request failed";
  if (APICallError.isInstance(error)) {
    return new APICallError({
      message,
      url: "",
      requestBodyValues: undefined,
      statusCode: error.statusCode,
      isRetryable: error.isRetryable,
    });
  }
  return new Error(message);
};

const callProvider = async <T>(call: () => PromiseLike<T>): Promise<T> => {
  try {
    return await call();
  } catch (error) {
    throw providerFailure(error);
  }
};

export const safeProviderErrors: LanguageModelMiddleware = {
  specificationVersion: "v4",
  wrapGenerate: async ({ doGenerate }) => await callProvider(doGenerate),
  async wrapStream({ doStream }) {
    const result = await callProvider(doStream);
    const reader = result.stream.getReader();
    // Both in-band error parts and rejected reads can carry raw provider data.
    const stream: typeof result.stream = new ReadableStream(
      {
        async pull(controller) {
          try {
            const part = await reader.read();
            if (part.done) {
              controller.close();
              return;
            }
            controller.enqueue(
              part.value.type === "error"
                ? { type: "error", error: providerFailure(part.value.error) }
                : part.value
            );
          } catch (error) {
            controller.error(providerFailure(error));
          }
        },
        async cancel(reason: unknown) {
          await callProvider(async () => {
            await reader.cancel(reason);
          });
        },
      },
      { highWaterMark: 0 }
    );
    return { ...result, stream };
  },
};
