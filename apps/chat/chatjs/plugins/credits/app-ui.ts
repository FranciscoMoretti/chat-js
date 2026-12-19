"use client";
import { definePlugin, slot } from "@/chatjs/core/ui/slots";
import { AccountSummary } from "@/integrations/account/slots";
import { CreditBalance } from "./balance";

export const appUi = definePlugin({
  id: "credits",
  slots: [slot(AccountSummary, CreditBalance)],
});
