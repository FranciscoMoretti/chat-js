import { release as current } from "@/public/create/factory/revision.generated.json";
import appearance from "@/public/create/appearance.json";
import agent from "@/public/create/factory/factory-agent.json";
import board from "@/public/create/factory/factory-board.json";
import worker from "@/public/create/factory/factory-worker.json";

const items = new Map<string, unknown>([
  ["appearance.json", appearance],
  ["factory-agent.json", agent],
  ["factory-board.json", board],
  ["factory-worker.json", worker],
]);

export const GET = async (
  _request: Request,
  context: {
    params: Promise<{ release: string; item: string }>;
  }
) => {
  const { release, item } = await context.params;
  const registry = items.get(item);
  if (release !== current || registry === undefined) {
    return Response.json(
      {
        error:
          "Factory registry revision unavailable. Open Create to copy a current install command.",
      },
      { status: 404, headers: { "cache-control": "no-store" } }
    );
  }
  return Response.json(registry, {
    headers: { "cache-control": "public, max-age=31536000, immutable" },
  });
};
