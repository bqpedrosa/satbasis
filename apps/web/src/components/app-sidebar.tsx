"use client";

import {
  Activity,
  Home,
  type LucideIcon,
  Settings,
  Wallet,
  XIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

type NavItem = {
  href: string;
  labelKey: "home" | "activity" | "sources" | "settings";
  icon: LucideIcon;
};

const NAV_ITEMS: NavItem[] = [
  { href: "/", labelKey: "home", icon: Home },
  { href: "/activity", labelKey: "activity", icon: Activity },
  { href: "/sources", labelKey: "sources", icon: Wallet },
  { href: "/settings", labelKey: "settings", icon: Settings },
];

export const AppSidebar = () => {
  const t = useTranslations("Shell");
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();

  const handleCloseMobileSidebar = () => {
    setOpenMobile(false);
  };

  return (
    <Sidebar
      collapsible="icon"
      mobileTitle={t("brand")}
      mobileDescription={t("mobileDescription")}
    >
      <SidebarHeader>
        <div className="flex items-center gap-2 group-data-[collapsible=icon]:justify-center">
          <span className="flex-1 truncate text-sm font-semibold group-data-[collapsible=icon]:hidden">
            {t("brand")}
          </span>
          {isMobile && (
            <Button
              variant="ghost"
              size="icon-sm"
              className="absolute top-3 right-3"
              aria-label={t("closeSidebar")}
              onClick={handleCloseMobileSidebar}
            >
              <XIcon />
            </Button>
          )}
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_ITEMS.map(({ href, labelKey, icon: Icon }) => (
                <SidebarMenuItem key={href}>
                  <SidebarMenuButton
                    isActive={
                      href === "/"
                        ? pathname === "/"
                        : pathname.startsWith(href)
                    }
                    tooltip={t(`nav.${labelKey}`)}
                    render={
                      <Link href={href} onClick={handleCloseMobileSidebar} />
                    }
                  >
                    <Icon />
                    <span className="group-data-[collapsible=icon]:hidden">
                      {t(`nav.${labelKey}`)}
                    </span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
    </Sidebar>
  );
};
