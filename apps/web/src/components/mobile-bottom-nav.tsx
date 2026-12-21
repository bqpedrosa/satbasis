"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib";
import { isNavItemActive, NAV_ITEMS } from "./nav-items";

export const MobileBottomNav = () => {
  const t = useTranslations("Shell");
  const pathname = usePathname();

  return (
    <nav
      aria-label={t("mobileDescription")}
      className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {NAV_ITEMS.map(({ href, labelKey, icon: Icon }) => {
        const active = isNavItemActive(pathname, href);

        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center justify-center gap-1 py-2 text-xs",
              active ? "text-foreground" : "text-muted-foreground",
            )}
          >
            <Icon className="size-5" aria-hidden="true" />
            <span>{t(`nav.${labelKey}`)}</span>
          </Link>
        );
      })}
    </nav>
  );
};
