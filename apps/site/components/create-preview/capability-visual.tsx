"use client";

import { useState } from "react";
import { AgentCategoryIcon } from "./agent-category-icon";
import { capabilitySymbol } from "./capability-symbol";
import { capabilityBrandIcon } from "./capability-visuals";

export const CapabilityVisual = ({
  id,
  category = "other",
}: {
  readonly id: string;
  readonly category?: string;
}) => {
  const [image, setImage] = useState<{ src: string; loaded: boolean }>();
  const icon = capabilityBrandIcon(id);
  const symbol = capabilitySymbol(id);
  const state = image?.src === icon ? image : undefined;
  const loaded = state?.loaded === true;
  const fallbackKind = symbol === undefined ? "category" : "symbol";
  return (
    <span
      aria-hidden="true"
      className="bg-muted text-muted-foreground relative flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md border"
      data-capability-visual={loaded ? "brand" : fallbackKind}
    >
      {!loaded &&
        (symbol ?? (
          <AgentCategoryIcon category={category} className="size-4" />
        ))}
      {icon !== undefined && state?.loaded !== false && (
        // eslint-disable-next-line nextjs/no-img-element -- Small, bundled brand assets need no image optimization.
        <img
          key={icon}
          src={icon}
          alt=""
          width={32}
          height={32}
          loading="lazy"
          className="absolute size-8 bg-white object-contain p-1.5"
          style={{ opacity: loaded ? 1 : 0 }}
          ref={(element) => {
            // A server-rendered logo may finish before hydration attaches onLoad.
            if (state === undefined && element?.complete === true) {
              setImage({ src: icon, loaded: element.naturalWidth > 0 });
            }
          }}
          onLoad={() => {
            setImage({ src: icon, loaded: true });
          }}
          onError={() => {
            setImage({ src: icon, loaded: false });
          }}
        />
      )}
    </span>
  );
};
