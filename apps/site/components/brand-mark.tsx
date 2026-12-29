import { mark } from "@chatjs/brand/identity";

export const BrandMark = ({
  className,
  path = mark.path,
}: {
  className?: string;
  path?: string;
}) => (
  <svg
    aria-hidden="true"
    className={className}
    fill="currentColor"
    viewBox={mark.viewBox}
  >
    <path d={path} />
  </svg>
);
