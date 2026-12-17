import { factory } from "@/integrations/factory/lib/board/factory";
import { boardAccount } from "@/integrations/factory/lib/board-account";
import { channel } from "@/integrations/factory/lib/project";
import type { BoardAccess } from "./access";

const reader = factory.as(null, { can: { [`${channel()}/`]: ["read"] } });

export const agentActor = async () => (await reader.me()).actor;

export const requestBoard = async (member: BoardAccess, path: string) => {
  const account = await boardAccount(member.user);
  return await reader.request(path, { as: account.handle, method: "GET" });
};
