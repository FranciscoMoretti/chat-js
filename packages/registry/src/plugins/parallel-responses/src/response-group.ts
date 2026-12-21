import type { z } from "zod";

import {
  recordEveResponseGroupRejection,
  reserveEveResponseGroup,
} from "./response-group-queries";
import type { ReadonlyNativeSurface } from "@/lib/readonly-native-surface";

import { startConversation } from "@/lib/conversations/start-conversation";
import type { EveResponseGroupResult } from "./response-group-contracts";
import { eveResponseGroupInput } from "./response-group-input";

type CandidateResult = EveResponseGroupResult["candidates"][number];

/**
 * Independent workspaces may run together; shared-workspace forks advance in order with stable identities.
 *
 * @param {string} ownerId - Owner whose comparison group and candidate identities are reserved.
 * @param {z.infer<typeof eveResponseGroupInput>} value - Comparison input validated before reservation and dispatch.
 * @returns {Promise<{ id: string; candidates: CandidateResult[] }>} The group identity and ordered bound, rejected, unresolved or waiting candidate results; later root candidates remain waiting until the primary binds.
 */
export const createEveResponseGroup = async (
  ownerId: string,
  value: ReadonlyNativeSurface<z.infer<typeof eveResponseGroupInput>>
): Promise<EveResponseGroupResult> => {
  const input = eveResponseGroupInput.parse(value);
  const group = await reserveEveResponseGroup(ownerId, input);
  const dispatch = async (
    candidate: ReadonlyNativeSurface<(typeof group.candidates)[number]>
  ): Promise<CandidateResult> => {
    const { fork } = input;
    const forkKind = input.forkKind ?? "comparison";
    try {
      await recordEveResponseGroupRejection(
        ownerId,
        group.id,
        candidate.operationId
      );
      const { outcome } = await startConversation(ownerId, {
        message: input.message,
        modelId: candidate.modelId,
        operationId: candidate.operationId,
        selectedTool: input.selectedTool,
        ...(fork ? { fork, forkKind } : { projectId: input.projectId }),
      });
      if (outcome.state === "rejected") {
        await recordEveResponseGroupRejection(
          ownerId,
          group.id,
          candidate.operationId,
          {
            error: outcome.error,
            ...(outcome.code !== undefined && { code: outcome.code }),
          }
        );
      }
      return { ...candidate, ...outcome };
    } catch {
      // Network loss and native uncertainty are retried with this exact identity.
      return { ...candidate, state: "unresolved" };
    }
  };
  if (input.fork) {
    const candidates: CandidateResult[] = [];
    let blocked = false;
    for (const candidate of group.candidates) {
      if (blocked) {
        candidates.push({ ...candidate, state: "waiting" });
        continue;
      }
      // oxlint-disable-next-line eslint/no-await-in-loop -- Fork candidates share one workspace; advance only in order and stop at unconfirmed delivery or certified workspace backpressure.
      const result = await dispatch(candidate);
      candidates.push(result);
      blocked = result.state === "waiting" || result.state === "unresolved";
    }
    return { candidates, id: group.id };
  }
  const [first, ...rest] = group.candidates;
  if (!(first !== undefined)) {
    throw new Error("Response group has no candidates.");
  }
  const primary = await dispatch(first);
  if (primary.state !== "bound") {
    return {
      candidates: [
        primary,
        ...rest.map(
          (candidate) =>
            ({ ...candidate, state: "waiting" }) satisfies CandidateResult
        ),
      ],
      id: group.id,
    };
  }
  const candidates = await Promise.all(
    rest.map(async (candidate) => await dispatch(candidate))
  );
  return { candidates: [primary, ...candidates], id: group.id };
};
