"use client";

import type { FormEvent, ReactNode } from "react";
import { DialogBody } from "@/components/ui/dialog";

type IntakeFormProps = {
  children: ReactNode;
  footer: ReactNode;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

export const IntakeForm = ({
  children,
  footer,
  onSubmit,
}: Readonly<IntakeFormProps>) => {
  return (
    <form className="flex min-h-0 flex-1 flex-col gap-4" onSubmit={onSubmit}>
      <DialogBody className="flex flex-col gap-4">{children}</DialogBody>
      {footer}
    </form>
  );
};
