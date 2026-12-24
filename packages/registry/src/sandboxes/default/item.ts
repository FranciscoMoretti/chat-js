import { defineSandboxItem } from "../../../authoring";

export default defineSandboxItem({
  id: "default",
  title: "Automatic",
  description:
    "EVE selects Vercel on Vercel, Docker when available, or a simulated shell in development.",
  persistent: true,
  runtimes: ["python", "javascript"],
});
