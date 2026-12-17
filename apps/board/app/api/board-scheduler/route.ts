import { scheduler } from "../../../integrations/worker/lib/board/service";

export const maxDuration = 300;

export async function POST(request: Request) {
  return scheduler ? scheduler(request) : new Response("Not found", { status: 404 });
}
