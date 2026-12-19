import { board } from "@vercel/board";
import { factory } from "./factory.ts";
import { usesBoardServiceAuth } from "../local-board.ts";

export const factoryClient = usesBoardServiceAuth() ? board() : factory;
