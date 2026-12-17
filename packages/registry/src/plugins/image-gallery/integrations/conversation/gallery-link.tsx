"use client";
import { Folders } from "lucide-react";
import { SidebarLink } from "@/components/navigation-links";
import { SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";

export const GalleryLink = ({ ownerId }: { readonly ownerId?: string }) => {
  const { setOpenMobile } = useSidebar();
  if (ownerId === undefined || ownerId === "") {
    return null;
  }
  return (
    <SidebarMenuItem>
      <SidebarLink
        href="/gallery"
        onNavigate={() => {
          setOpenMobile(false);
        }}
      >
        <Folders />
        <span>Library</span>
      </SidebarLink>
    </SidebarMenuItem>
  );
};
