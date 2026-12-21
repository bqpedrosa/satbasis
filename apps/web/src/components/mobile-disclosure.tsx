"use client";

import { ChevronDown } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { cn } from "@/lib";

type MobileDisclosureProps = {
  label: string;
  summary?: string;
  testIdPrefix: string;
  children: ReactNode;
};

export const MobileDisclosure = ({
  label,
  summary,
  testIdPrefix,
  children,
}: Readonly<MobileDisclosureProps>) => {
  const [open, setOpen] = useState(false);
  const regionId = useId();
  const buttonTestId = `${testIdPrefix}-disclosure`;
  const regionTestId = `${testIdPrefix}-disclosure-region`;

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        data-testid={buttonTestId}
        aria-expanded={open}
        aria-controls={regionId}
        onClick={() => setOpen((current) => !current)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border bg-background px-3 py-2 text-left text-sm font-medium"
      >
        <span className="min-w-0 truncate">{label}</span>
        <span className="flex shrink-0 items-center gap-2">
          {summary === undefined ? null : (
            <span className="text-xs font-normal text-muted-foreground tabular-nums">
              {summary}
            </span>
          )}
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180",
            )}
          />
        </span>
      </button>
      <div
        id={regionId}
        data-testid={regionTestId}
        hidden={!open}
        className="flex flex-col gap-4"
      >
        {children}
      </div>
    </div>
  );
};
