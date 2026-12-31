import type { SessionProfile } from "@/chatjs/core/session/contracts";
import { resolveEveModel } from "@/lib/eve/model-selection";
import { boardParticipation } from "@/chatjs/shared/board/participation";

const board = boardParticipation();

export default {
  ...board,
  async resolveModel(context, id) {
    const model = await resolveEveModel(id);
    return { ...model, model: board.restrictModel(context, model.model) };
  },
} satisfies SessionProfile;
