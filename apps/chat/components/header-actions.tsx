"use client";

import { Hint } from "@/components/hint";
import { ChatHeaderActions } from "./chat/chat-header";
import { memo } from "react";
import { Button } from "@/components/ui/button";

import { DocsLink } from "@/components/docs-link";

import { GitHubLink } from "@/components/github-link";
import { LogIn } from "@/components/app-icons";

import type { JSX as ReactJSX } from "react";

import { useRouter } from "next/navigation";

import { useNavigation } from "./navigation-context";
import { useSession } from "@/providers/session-provider";

const PureHeaderActions = (): ReactJSX.Element => {
  const { data: session, isPending } = useSession();
  const user = session?.user;
  const router = useRouter();
  const navigation = useNavigation();

  return (
    <ChatHeaderActions>
      {!isPending && !user && (
        <Hint
          trigger={
            <Button
              aria-label="Sign in"
              className="h-8 px-3"
              onClick={() => {
                if (navigation) {
                  navigation.navigate("/login");
                  return;
                }
                router.push("/login");
                router.refresh();
              }}
              size="sm"
              variant="outline"
            >
              <LogIn className="mr-2 h-4 w-4" />
              <span className="hidden sm:inline">Sign in</span>
            </Button>
          }
        >
          Sign in to your account
        </Hint>
      )}
      <DocsLink />
      <GitHubLink />
    </ChatHeaderActions>
  );
};

export const HeaderActions = memo(PureHeaderActions);
