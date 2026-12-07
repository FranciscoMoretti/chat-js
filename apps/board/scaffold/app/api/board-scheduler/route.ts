import { scheduler } from "../../../integrations/factory/app/api/board/[[...path]]/factory";

export const maxDuration = 300;

export async function POST(request: Request) {
  return scheduler ? scheduler(request) : new Response("Not found", { status: 404 });
}
