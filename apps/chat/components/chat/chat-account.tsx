"use client";

import { Settings } from "@/components/app-icons";
import { AccountSummary } from "@/components/chat-slots";
import { MenuLink } from "@/components/navigation-links";
import { AccountMenu } from "@/components/shared/account-menu";
import type { ComponentProps } from "react";

export const ChatAccount = (props: ComponentProps<typeof AccountMenu>) => (
  <AccountMenu
    {...props}
    summary={<AccountSummary />}
    menuItems={
      <MenuLink href="/settings">
        <Settings className="mr-2 size-4" />
        Settings
      </MenuLink>
    }
  />
);
