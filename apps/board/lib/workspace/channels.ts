import type { ChannelsPage } from "@vercel/board";
import { and, eq, inArray } from "drizzle-orm";
import { prefixFor } from "./store";
import { parseDirectChannel } from "./direct";
import { listAgentDirectory } from "./agent-profiles";
import { agentProfileHandle } from "./agent-profile";
import { legacyId } from "./policy";
import { getDb } from "@/lib/db/client";
import type { BoardAccess } from "./access";
import { requestBoard } from "./board";
import { readBoardJson } from "./body";
import { channelChange } from "./channel";
import type { WorkspaceChannel } from "./channel";
import { channelDetails, channelPreferences } from "./channel-schema";

export const describeChannels = async (
  member: BoardAccess,
  page: ChannelsPage
) => {
  const paths = page.channels.map(({ path }) => path);
  if (!paths.length) {
    return page;
  }
  const [details, preferences] = await Promise.all([
    getDb()
      .select()
      .from(channelDetails)
      .where(inArray(channelDetails.path, paths)),
    getDb()
      .select()
      .from(channelPreferences)
      .where(
        and(
          eq(channelPreferences.userId, member.user.id),
          inArray(channelPreferences.path, paths)
        )
      ),
  ]);
  const byPath = new Map(
    details.map(({ path, name, topic }) => [path, { name, topic }])
  );
  const agents =
    member.workspace.id === legacyId &&
    paths.some((path) => parseDirectChannel(path) !== null)
      ? await listAgentDirectory(legacyId)
      : [];
  const positions = new Map(
    preferences.map(({ path, position }) => [path, position])
  );
  return {
    ...page,
    channels: page.channels.map((item): WorkspaceChannel => {
      const direct = parseDirectChannel(item.path);
      const agent =
        direct &&
        agents.find(({ id }) => agentProfileHandle(id) === direct.agent);
      return {
        ...item,
        canManage: direct === null && member.role === "owner",
        details: direct
          ? { name: agent?.name ?? "Agent", topic: "Private conversation" }
          : byPath.get(item.path),
        position: positions.get(item.path) ?? "normal",
      };
    }),
  };
};

const error = (status: number, message: string) =>
  Response.json({ error: { message } }, { status });

export const verifyChannel = async (member: BoardAccess, path: string) => {
  if (!path.startsWith(prefixFor(member.workspace.id))) {
    return error(404, "Channel not found.");
  }
  // A channel's path is its durable SDK identity. Display names never change grants or links.
  const response = await requestBoard(
    member,
    `/channels?${new URLSearchParams({ prefix: path, limit: "1" }).toString()}`
  );
  if (!response.ok) {
    return error(response.status, "Could not verify channel access.");
  }
  // The authenticated Board SDK returns a ChannelsPage for this request.
  // oxlint-disable-next-line typescript/no-unsafe-assignment
  const page: ChannelsPage = await response.json();
  if (page.channels[0]?.path !== path) {
    return error(404, "Channel not found.");
  }
  return await member.revalidate();
};

export const changeChannel = async (request: Request, member: BoardAccess) => {
  const body = await readBoardJson(request);
  if (body instanceof Response) {
    return body;
  }
  const input = channelChange.safeParse(body);
  if (!input.success) {
    return error(400, "Check the channel name, topic and sidebar choice.");
  }
  const { path, position, details } = input.data;
  if (details && member.role !== "owner") {
    return error(403, "Only the workspace owner can edit channel details.");
  }
  const denied = await verifyChannel(member, path);
  if (denied) {
    return denied;
  }
  const userId = member.user.id;
  await getDb().transaction(async (tx) => {
    if (details) {
      await tx
        .insert(channelDetails)
        .values({ path, name: "", topic: "", ...details })
        .onConflictDoUpdate({ target: channelDetails.path, set: details });
    }
    if (position === undefined) {
      return;
    }
    if (position === "normal") {
      await tx
        .delete(channelPreferences)
        .where(
          and(
            eq(channelPreferences.userId, userId),
            eq(channelPreferences.path, path)
          )
        );
      return;
    }
    await tx
      .insert(channelPreferences)
      .values({ path, userId, position })
      .onConflictDoUpdate({
        target: [channelPreferences.userId, channelPreferences.path],
        set: { position },
      });
  });
  return Response.json({ saved: true });
};
