import { defineMemory } from "eve/memory";
import type { MemoryDefinition } from "eve/memory";
import { byPrincipal } from "eve/memory/scope";

// EVE resolves this before recall, tools and capture. A service identity or
// shared channel never gets a persistent scope, even for a constant provider key.
export const privateMemory = (slot: MemoryDefinition) =>
  defineMemory({
    ...slot,
    async scope(context) {
      const { current, initiator, steeredBy } = context.session.auth;
      if (
        context.channel.kind !== "channel:eve" ||
        current?.principalType !== "user" ||
        initiator?.principalType !== "user" ||
        !current.principalId ||
        current.principalId !== initiator.principalId ||
        current.authenticator !== initiator.authenticator ||
        current.issuer !== initiator.issuer ||
        (steeredBy?.length ?? 0) > 0
      ) {
        return null;
      }
      const principal = byPrincipal(context);
      if (principal === null) {
        return null;
      }
      const value =
        typeof slot.scope === "function"
          ? await slot.scope(context)
          : slot.scope;
      // Keep EVE's native per-user partition intact. A broader custom scope
      // can narrow a private partition, never merge two users' memories.
      if (value === null || value === principal) {
        return value;
      }
      return [principal, ...(typeof value === "string" ? [value] : value)];
    },
  });
