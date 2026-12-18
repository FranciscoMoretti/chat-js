import { scheduler } from "../../../integrations/factory/lib/board/factory";

export const maxDuration = 300;

export const POST = async (request: Request) =>
  scheduler
    ? await scheduler(request)
    : new Response("Not found", { status: 404 });
