"use client";

import { PanelLeftIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui";
import { useSidebar } from "@/components/ui/sidebar";

type AppSidebarTriggerProps = {
  className?: string;
};

export const AppSidebarTrigger = ({
  className,
}: Readonly<AppSidebarTriggerProps>) => {
  const t = useTranslations("Shell");
  const { toggleSidebar } = useSidebar();

  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className={className}
      onClick={toggleSidebar}
      aria-label={t("toggleSidebar")}
    >
      <PanelLeftIcon />
    </Button>
  );
};
