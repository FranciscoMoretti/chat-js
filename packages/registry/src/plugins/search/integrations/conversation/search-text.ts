import type { SessionEvent } from "eve/client";

const MAX_SEARCH_QUERY_LENGTH = 255;

interface EveSearchText {
  readonly key: string;
  readonly text: string;
}

const eveEventSearchText = (event: SessionEvent): EveSearchText[] => {
  if (event.type === "delivery.consumed") {
    const text = event.data.parts
      .flatMap((part) => (part.kind === "text" ? [part.text] : []))
      .join("\n");
    return [
      ...(event.data.history ?? []).flatMap((message, index) =>
        message.text.trim()
          ? [
              {
                key: `${event.data.deliveryId}:history:${index}`,
                text: message.text,
              },
            ]
          : []
      ),
      ...(text.trim()
        ? [{ key: `delivery:${event.data.deliveryId}`, text }]
        : []),
    ];
  }
  if (
    event.type === "content.completed" &&
    event.data.kind === "text" &&
    event.data.phase === "reply" &&
    typeof event.data.value === "string" &&
    event.data.value.trim()
  ) {
    return [{ key: `part:${event.data.partId}`, text: event.data.value }];
  }
  return [];
};
export { eveEventSearchText, MAX_SEARCH_QUERY_LENGTH };
export type { EveSearchText };
