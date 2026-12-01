import {
  discoverRegistry,
  registryDiscoveryErrors,
} from "../../../lib/external-registry";
import { registrySourceSchema } from "../../../../../packages/registry/registry-source";

export const GET = async (request: Request): Promise<Response> => {
  const query = new URL(request.url).searchParams;
  const source = registrySourceSchema.safeParse({
    url: query.get("url"),
    namespace: query.get("namespace") ?? undefined,
    itemTemplate: query.get("itemTemplate") ?? undefined,
  });
  if (!source.success) {
    return Response.json(
      { error: source.error.issues[0].message },
      { status: 400 }
    );
  }
  const result = await discoverRegistry(source.data);
  if ("error" in result) {
    return Response.json(
      { error: registryDiscoveryErrors[result.error] },
      { status: result.error === "unavailable" ? 502 : 422 }
    );
  }
  return Response.json(result.catalog);
};
