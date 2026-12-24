import { and, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { auth } from "../auth";
import { betterAuth } from "better-auth";
import { organization } from "better-auth/plugins/organization";
import { db } from "../db/client";
import { withMembershipLock } from "./membership-lock";
import { user } from "../db/auth-schema";
import { member, organizationInvitation as invite } from "./schema";
import { emailKey } from "./policy";

// Use the existing account adapter, cookie namespace and verification policy.
// This API has no public HTTP handler. Its only entry points are the authorized
// workspace routes below. The document URL still selects a Board per tab.
const organizations = betterAuth({
  ...auth.options,
  plugins: [
    organization({
      allowUserToCreateOrganization: false,
      disableOrganizationDeletion: true,
      requireEmailVerificationOnInvitation: true,
    }),
  ],
});

const pending = (id: string) =>
  and(
    eq(invite.organizationId, id),
    eq(invite.status, "pending"),
    gt(invite.expiresAt, new Date())
  );
const invitationFor = async (id: string, email: string) => {
  const rows = await db
    .select({ id: invite.id })
    .from(invite)
    .where(and(pending(id), eq(invite.email, email)));
  return rows.at(0);
};
export const workspaceMembers = async (id: string) => {
  const [people, invites] = await Promise.all([
    db
      .select({ email: user.email })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(and(eq(member.organizationId, id), eq(member.role, "member"))),
    db.select({ email: invite.email }).from(invite).where(pending(id)),
  ]);
  return [
    ...people.map(({ email }) => ({
      email: emailKey(email),
      status: "member" as const,
    })),
    ...invites.map(({ email }) => ({
      email: emailKey(email),
      status: "pending" as const,
    })),
  ].toSorted((a, b) => a.email.localeCompare(b.email));
};
const findMember = async (organizationId: string, email: string) => {
  const people = await db
    .select({ id: member.id })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(
      and(
        eq(member.organizationId, organizationId),
        eq(member.role, "member"),
        eq(sql`lower(${user.email})`, email)
      )
    );
  return people.at(0);
};
export const acceptWorkspaceInvitation = async (
  organizationId: string,
  address: string,
  headers: Headers
) => {
  const email = emailKey(address);
  if (
    !z.uuid().safeParse(organizationId).success ||
    !(await invitationFor(organizationId, email))
  ) {
    return;
  }
  await withMembershipLock(organizationId, email, async () => {
    const pendingInvite = await invitationFor(organizationId, email);
    if (pendingInvite) {
      try {
        await organizations.api.acceptInvitation({
          headers,
          body: { invitationId: pendingInvite.id },
        });
      } catch (error) {
        // Better Auth can mark the invitation accepted before inserting the
        // member. Only restore this attempt while still holding the address lock.
        if (!(await findMember(organizationId, email))) {
          await db
            .update(invite)
            .set({ status: "pending" })
            .where(
              and(
                eq(invite.id, pendingInvite.id),
                eq(invite.status, "accepted")
              )
            );
        }
        throw error;
      }
    }
  });
};
export const changeMembership = async (
  organizationId: string,
  email: string,
  grant: boolean,
  headers: Headers,
  revalidate: () => Promise<Response | null>
) =>
  await withMembershipLock(organizationId, email, async () => {
    const person = await findMember(organizationId, email);
    const invitation = await invitationFor(organizationId, email);
    const denied = await revalidate();
    if (denied) {
      return denied;
    }
    if (grant) {
      if (!person && !invitation) {
        await organizations.api.createInvitation({
          headers,
          body: { organizationId, email, role: "member" },
        });
      }
      return null;
    }
    if (invitation) {
      await organizations.api.cancelInvitation({
        headers,
        body: { invitationId: invitation.id },
      });
    }
    if (person) {
      await organizations.api.removeMember({
        headers,
        body: { organizationId, memberIdOrEmail: person.id },
      });
    }
    return null;
  });
