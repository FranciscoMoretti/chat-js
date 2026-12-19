import { board } from "@vercel/board";
import { boardService } from "./service.ts";
import { usesBoardServiceAuth } from "../local-board.ts";

export const workerClient = usesBoardServiceAuth() ? board() : boardService;
