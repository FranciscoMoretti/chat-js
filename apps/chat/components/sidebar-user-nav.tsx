"use client";

import { ChatAccount } from "./chat/chat-account";
import { useAccountControl } from "./shared/use-account-control";

export const SidebarUserNav = () => <ChatAccount {...useAccountControl()} />;
