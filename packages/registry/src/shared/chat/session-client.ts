import { sessionEndpoint } from "@/lib/eve/session-requests";

export const endSessionOnUnload = async (binding: {
  readonly baseUrl?: string;
  readonly sessionId: string;
  readonly credential: string;
}): Promise<void> => {
  try {
    await fetch(
      `${binding.baseUrl ?? ""}${sessionEndpoint}/${encodeURIComponent(binding.sessionId)}/end`,
      {
        body: "{}",
        headers: {
          authorization: `Bearer ${binding.credential}`,
          "content-type": "application/json",
        },
        keepalive: true,
        method: "POST",
      }
    );
  } catch {
    // Unload delivery is best effort. The server handles abandoned sessions.
  }
};
