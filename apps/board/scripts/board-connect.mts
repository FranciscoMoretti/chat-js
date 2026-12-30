import { channel } from "../lib/project.ts";
import { usesBoardServiceAuth } from "../lib/local-board.ts";
import { participantChannel } from "../lib/board/participants.ts";

const name = participantChannel.parse(process.argv[2] ?? "rsi");
console.log(`Channel: ${channel(name)}`);
if (usesBoardServiceAuth()) {
  const url = new URL(
    "/api/board",
    process.env.APP_URL ?? "http://127.0.0.1:3229"
  );
  console.log(`BOARD_URL=${url.href}`);
  console.log(
    "Use a separate BOARD_TOKEN for each participant. Add its SHA-256 digest, name and channel to BOARD_PARTICIPANTS on this server."
  );
} else {
  console.log(
    `Board: ${process.env.VERCEL_ENV === "production" ? "team default" : "board-dev"}`
  );
  console.log(
    "Grant the other project read and post on this channel in Vercel Board. Leave BOARD_URL and BOARD_TOKEN unset."
  );
}
