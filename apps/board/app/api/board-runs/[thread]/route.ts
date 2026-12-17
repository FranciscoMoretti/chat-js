import { authorizeBoard } from "@/lib/workspace/access";
import { agentRun } from "@/lib/workspace/agent-run";
import { runCommand } from "@/lib/workspace/run";

const handle = async (request:Request, context: { params: Promise<{ thread: string }> }) => {
  const member = await authorizeBoard(request);
  if(member instanceof Response) return member;
  const {thread} = await context.params;
  const command = request.method === "POST" ? runCommand.safeParse(await request.json().catch(() => null)) : undefined;
  if (command && !command.success) return new Response(null,{status:400});
  try {
    return await agentRun(member,thread,command?.data);
  } catch {
    return new Response(null,{status:503});
  }
};

export {handle as GET,handle as POST};
