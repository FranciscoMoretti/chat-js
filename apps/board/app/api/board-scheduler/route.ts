import { scheduler } from "../../../lib/board/service";

export const maxDuration = 300;

export const POST = async (request: Request) =>
  scheduler
    ? await scheduler(request)
    : new Response("Not found", { status: 404 });
