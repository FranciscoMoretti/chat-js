"use client";

import { ChatHeaderActions } from "./chat/chat-header";
import { SignInButton } from "./sign-in-button";

export const HeaderActions = () => (
  <ChatHeaderActions>
    <SignInButton />
  </ChatHeaderActions>
);
