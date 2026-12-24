import { defineSandboxItem } from "../../../authoring";

export default defineSandboxItem({
  id: "docker",
  title: "Docker",
  description:
    "Containers on a reachable Docker host, with native Python and Node processes.",
  persistent: true,
  runtimes: ["python", "javascript"],
});
