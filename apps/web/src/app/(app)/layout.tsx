import type { ReactNode } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";

type AppLayoutProps = {
  children: ReactNode;
};

export default function AppLayout({ children }: Readonly<AppLayoutProps>) {
  return (
    <TooltipProvider>
      <SidebarProvider open>
        <AppSidebar />
        <SidebarInset className="min-w-0">
          <div className="flex-1 p-4 pb-[calc(6rem+env(safe-area-inset-bottom))] md:p-6">
            {children}
          </div>
          <MobileBottomNav />
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  );
}
