"use client";

import { useTranslations } from "next-intl";

type StorageWriteErrorProps = {
  testId: string;
};

export const StorageWriteError = ({
  testId,
}: Readonly<StorageWriteErrorProps>) => {
  const t = useTranslations("Errors");

  return (
    <p role="alert" data-testid={testId} className="text-xs text-destructive">
      {t("storageWrite")}
    </p>
  );
};
