import { z } from "zod";
import {
  reportCard,
  researchProgress,
  researchQuestion,
} from "@/agent/lib/research/schemas";

// Rendering a transcript requires only the visible result. The sandbox path
// and call identity stay in the producer and publication contracts.
export const researchOutput = z.union([
  researchProgress,
  researchQuestion,
  reportCard,
]);
export { researchInput } from "@/agent/lib/research/schemas";
