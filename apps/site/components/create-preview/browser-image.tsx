import type { ComponentProps } from "react";

// Inspector assets are authorized blob URLs. The standalone bundle can
// display them directly, using the same image props as the Next.js modal.
const BrowserImage = ({
  alt,
  ...props
}: Readonly<
  Pick<
    ComponentProps<"img">,
    "alt" | "className" | "loading" | "onError" | "src"
  >
>) => (
  // oxlint-disable-next-line next/no-img-element -- This adapter runs in the standalone browser bundle with a resolved attachment URL.
  <img alt={alt} {...props} />
);

export default BrowserImage;
