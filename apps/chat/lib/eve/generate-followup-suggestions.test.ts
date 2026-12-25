import { expect, it, vi } from "vitest";
import { suggestForTurn } from "@/chatjs/plugins/followup-suggestions/suggest-for-turn";

const exchange = {
  assistant: "Rain is liquid precipitation.",
  user: "What is rain?",
};
const suggestions = [
  "How do clouds form?",
  "Why do raindrops fall?",
  "How is rainfall measured?",
];

const fixture = () => {
  const generate = vi
    .fn<() => Promise<readonly string[]>>()
    .mockResolvedValue(suggestions);
  const save = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
  const claim = vi
    .fn<
      () => Promise<{ generate: typeof generate; save: typeof save } | null>
    >()
    .mockResolvedValue({ generate, save });
  return { claim, generate, save, enabled: true };
};

it("uses only the operations bound to the claimed completion", async () => {
  const turn = fixture();
  await suggestForTurn(exchange, turn);
  expect(turn.generate).toHaveBeenCalledExactlyOnceWith(exchange);
  expect(turn.save).toHaveBeenCalledExactlyOnceWith(suggestions);
});

it("skips disabled and blank completions before claiming", async () => {
  const turn = fixture();
  await suggestForTurn(exchange, { ...turn, enabled: false });
  await suggestForTurn({ ...exchange, assistant: "  " }, turn);
  expect(turn.claim).not.toHaveBeenCalled();
});

it("never generates after an interrupted or duplicate claim", async () => {
  const turn = fixture();
  turn.claim.mockResolvedValue(null);
  await suggestForTurn(exchange, turn);
  expect(turn.generate).not.toHaveBeenCalled();
});

it.each(["claim", "generate", "save"] as const)(
  "leaves %s failure to the optional hook without retries",
  async (stage) => {
    const turn = fixture();
    const error = new Error("unavailable");
    turn[stage].mockRejectedValue(error);
    await expect(suggestForTurn(exchange, turn)).rejects.toBe(error);
    expect(turn.claim).toHaveBeenCalledOnce();
    expect(turn.generate).toHaveBeenCalledTimes(stage === "claim" ? 0 : 1);
    expect(turn.save).toHaveBeenCalledTimes(stage === "save" ? 1 : 0);
  }
);
