import {
  Activity,
  Home,
  type LucideIcon,
  Settings,
  Wallet,
} from "lucide-react";

export type NavItem = {
  href: string;
  labelKey: "home" | "activity" | "sources" | "settings";
  icon: LucideIcon;
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/", labelKey: "home", icon: Home },
  { href: "/activity", labelKey: "activity", icon: Activity },
  { href: "/sources", labelKey: "sources", icon: Wallet },
  { href: "/settings", labelKey: "settings", icon: Settings },
];

export const isNavItemActive = (pathname: string, href: string): boolean =>
  href === "/" ? pathname === "/" : pathname.startsWith(href);
