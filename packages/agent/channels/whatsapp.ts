import { createRedisState } from "@chat-adapter/state-redis";
import { createWhatsAppAdapter } from "@chat-adapter/whatsapp";
import { defineChannel, GET, POST } from "eve/channels";
import { chatSdkChannel, messageContentOf } from "eve/channels/chat-sdk";

const configured = [
  "REDIS_URL",
  "WHATSAPP_ACCESS_TOKEN",
  "WHATSAPP_APP_SECRET",
  "WHATSAPP_PHONE_NUMBER_ID",
  "WHATSAPP_VERIFY_TOKEN",
].every((name) => Boolean(process.env[name]));

const whatsapp = () => {
  const bridge = chatSdkChannel({
    userName: "Agent",
    adapters: { whatsapp: createWhatsAppAdapter() },
    state: createRedisState(),
    streaming: false,
  });
  bridge.bot.onDirectMessage(async (thread, message) => {
    await bridge.send(messageContentOf(message), {
      thread,
      idempotencyKey: message.id,
    });
  });
  return bridge.channel;
};

const unavailable = async () =>
  await Promise.resolve(
    new Response("WhatsApp credentials or Redis URL missing.", { status: 503 })
  );
export default configured
  ? whatsapp()
  : defineChannel({
      routes: [
        GET("/eve/v1/whatsapp", unavailable),
        POST("/eve/v1/whatsapp", unavailable),
      ],
    });
