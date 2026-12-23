import { workspaceUrl } from "@/lib/workspace/url";
import { z } from "zod";

// A competing request may still own the durable claim after the first wait.
// Join it once more. Never cache an unfinished claim as an empty result.
export const requestBoardGeneration = async (
  endpoint: string,
  signal?: AbortSignal
) => {
  const read = async () =>
    await fetch(workspaceUrl(endpoint), { method: "POST", signal });
  const first = await read();
  const result = first.status === 202 ? await read() : first;
  if (result.status !== 200) {
    throw new Error("Board generation unavailable");
  }
  return z.array(z.string()).parse(await result.json());
};
