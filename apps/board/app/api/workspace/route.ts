import { appAccess } from "@/lib/app-access";
import { readBoardJson } from "@/lib/workspace/body";
import { z } from "zod";
import { authorizeBoard } from "@/lib/workspace/access";
import { legacyId, emailKey, ownerEmail } from "@/lib/workspace/policy";
import {
  saveProfile,
  setInvitation,
  workspaceSettings,
} from "@/lib/workspace/settings";

const change = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("profile"),
    name: z.string().trim().min(1).max(80),
    notifications: z
      .strictObject({
        mentions: z.boolean(),
        replies: z.boolean(),
        tasks: z.boolean(),
      })
      .optional(),
  }),
  z.strictObject({
    action: z.enum(["invite", "revoke"]),
    email: z.string().trim().max(254).pipe(z.email()).transform(emailKey),
  }),
]);

const reply = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });

export const GET = async (request: Request) => {
  const member = await authorizeBoard(request);
  if (member instanceof Response) {
    return member;
  }
  return reply(await workspaceSettings(member.user, member.workspace));
};

export const POST = async (request: Request) => {
  const member = await authorizeBoard(request);
  if (member instanceof Response) {
    return member;
  }
  const body = await readBoardJson(request);
  if (body instanceof Response) {
    return body;
  }
  const input = change.safeParse(body);
  if (!input.success) {
    return reply({ error: "Check the name or email address." }, 400);
  }
  const denied = await member.revalidate();
  if (denied) {
    return denied;
  }
  const { data } = input;
  if (data.action === "profile") {
    await saveProfile(member.user.id, data.name, data.notifications);
    return reply(
      await workspaceSettings(
        { ...member.user, name: data.name },
        member.workspace
      )
    );
  }
  if (
    member.role !== "owner" ||
    data.email === emailKey(member.user.email) ||
    (member.workspace.id === legacyId && data.email === ownerEmail())
  ) {
    return reply({ error: "Only the owner can change member access." }, 403);
  }
  if (
    data.action === "invite" &&
    !appAccess.allows({ email: data.email, emailVerified: true })
  ) {
    return reply(
      { error: "This email is outside the app’s access policy." },
      400
    );
  }
  const error = await setInvitation(
    data.email,
    data.action === "invite",
    member,
    request.headers
  );
  if (error) {
    return error;
  }
  return reply(await workspaceSettings(member.user, member.workspace));
};
