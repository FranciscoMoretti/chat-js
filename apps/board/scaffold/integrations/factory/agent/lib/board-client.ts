import { board } from "@vercel/board";
import { factory } from "../../app/api/board/[[...path]]/factory.ts";
import { isLocalBoardServer } from "../../lib/local-board.ts";

export const factoryClient = isLocalBoardServer() ? board() : factory;
