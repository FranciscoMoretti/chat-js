import { defineSandboxItem } from "../../../authoring";

export default defineSandboxItem({
  id: "just-bash",
  title: "just-bash",
  description:
    "Simulated shell and filesystem. Cannot run native Python or Node processes.",
  persistent: true,
  runtimes: [],
});
