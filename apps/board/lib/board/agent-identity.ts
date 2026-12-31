import type { z } from "zod";
import type { destinationSchema } from "../../chatjs/shared/board/thread-protocol";
import { agentProfileHandle } from "../workspace/agent-profile";
import { parseDirectAgentProfile } from "../workspace/direct";

export type RestrictedScope =
  | {
      kind: "workspace";
      thread: string;
      destination: z.infer<typeof destinationSchema>;
    }
  | { kind: "participant"; thread: string; actor: string }
  | { kind: "agent"; profile: string; agentId: string; author: string };

export type AgentScope = Extract<RestrictedScope, { kind: "agent" }>;

export const matchesAgentProfile = ({
  profile,
  agentId,
  author,
}: Omit<AgentScope, "kind">) => {
  const handle = agentProfileHandle(agentId);
  const direct = parseDirectAgentProfile(profile);
  return (
    profile === handle ||
    (direct?.agentKey === handle.slice(-14) &&
      direct.humanKey === author.slice(-14))
  );
};
