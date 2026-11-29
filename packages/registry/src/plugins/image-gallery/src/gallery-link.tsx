"use client";
import { Folders } from "lucide-react";
import { InternalLink } from "@/components/internal-link";
import {
  SidebarMenuItem,
  SidebarMenuButton,
  useSidebar,
} from "@/components/ui/sidebar";

export const GalleryLink = ({ ownerId }: { readonly ownerId?: string }) => {
  const { setOpenMobile } = useSidebar();
  if (ownerId === undefined || ownerId === "") {
    return null;
  }
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={
          <InternalLink
            href="/gallery"
            onNavigate={() => {
              setOpenMobile(false);
            }}
          />
        }
      >
        <Folders />
        <span>Library</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
};
