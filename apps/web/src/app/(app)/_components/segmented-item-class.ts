import { cn } from "@/lib";

export const segmentedItemClass = cn(
  "text-muted-foreground",
  "hover:bg-foreground/5 hover:text-foreground",
  "aria-selected:bg-background aria-selected:text-foreground aria-selected:shadow-sm",
  "dark:aria-selected:bg-foreground/15",
  "aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm",
  "dark:aria-pressed:bg-foreground/15",
);
