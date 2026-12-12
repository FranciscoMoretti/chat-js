import { application } from "@/app.config";
import { checkReadiness } from "@/lib/readiness";
import { checkWorker } from "@/lib/eve/health";
import { workerDependencies } from "@/lib/eve/worker-dependencies";

export const GET = async (): Promise<Response> => {
  const ready = await checkReadiness(
    checkWorker,
    application.dependencies.map((name) => workerDependencies[name])
  );
  return Response.json(
    { status: ready ? "ready" : "unavailable" },
    { headers: { "cache-control": "no-store" }, status: ready ? 200 : 503 }
  );
};
