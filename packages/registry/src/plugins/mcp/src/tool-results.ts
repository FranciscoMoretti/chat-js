import { defineToolResult } from "@/chatjs/core/ui/slots";
import { eveMcpResult, parseToolId } from "./result";

const connectorResult = defineToolResult(eveMcpResult, (name, result) => ({
  title: parseToolId(name)?.toolName ?? name,
  output: result.output,
}));

export default [connectorResult];
