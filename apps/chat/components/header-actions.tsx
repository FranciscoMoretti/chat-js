"use client";

import { ChatHeaderActions } from "./chat/chat-header";
import { DocsLink } from "./docs-link";
import { GitHubLink } from "./github-link";
import { SignInButton } from "./sign-in-button";

export const HeaderActions = () => (
  <ChatHeaderActions>
    <SignInButton />
    <DocsLink />
    <GitHubLink />
  </ChatHeaderActions>
);
