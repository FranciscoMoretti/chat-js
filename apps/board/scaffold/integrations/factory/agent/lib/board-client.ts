import { board } from "@vercel/board";
import { factory } from "../../app/api/board/[[...path]]/factory.ts";
import { usesBoardServiceAuth } from "../../lib/local-board.ts";

export const factoryClient = usesBoardServiceAuth() ? board() : factory;
