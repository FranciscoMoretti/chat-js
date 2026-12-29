// Next bundles the app icon as a static image. The visual tests use a Vite URL.
import type { StaticImageData } from "next/image";

declare const icon: StaticImageData | string;
export default icon;
