import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";

type AppLayoutProps = {
  children: ReactNode;
};

export default async function AppLayout({
  children,
}: Readonly<AppLayoutProps>) {
  const t = await getTranslations("Shell");

  return (
    <TooltipProvider>
      <SidebarProvider open>
        <AppSidebar />
        <SidebarInset className="min-w-0">
          <div className="flex flex-1 flex-col p-4 pb-[calc(6rem+env(safe-area-inset-bottom))] md:p-6">
            <div className="flex-1">{children}</div>
            <footer className="mt-8 border-t pt-4 text-xs text-muted-foreground">
              {t("disclaimer")}
            </footer>
          </div>
          <MobileBottomNav />
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
