"use client";

import { useTranslations } from "next-intl";
import { StateAlert } from "@/components/state-alert";

type StorageWriteErrorProps = {
  testId: string;
};

export const StorageWriteError = ({
  testId,
}: Readonly<StorageWriteErrorProps>) => {
  const t = useTranslations("Errors");

  return (
    <StateAlert
      testId={testId}
      message={t("storageWrite")}
      className="text-xs text-destructive"
    />
  );
};
