"use client";

import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

type LabelProps = Omit<ComponentProps<"label">, "htmlFor"> & {
  htmlFor: string;
};

export const Label = ({
  className,
  htmlFor,
  children,
  ...props
}: Readonly<LabelProps>) => {
  return (
    <label
      htmlFor={htmlFor}
      data-slot="label"
      className={cn(
        "flex items-center gap-2 text-sm leading-none font-medium select-none cursor-pointer group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
    </label>
  );
};
