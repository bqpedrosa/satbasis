"use client";

import { useTranslations } from "next-intl";
import { Input } from "@/components/ui";
import { Label } from "@/components/ui/label";

type SourceLabelFieldProps = {
  id: string;
  value: string;
  error: string | null;
  onChange: (value: string) => void;
};

export const SourceLabelField = ({
  id,
  value,
  error,
  onChange,
}: Readonly<SourceLabelFieldProps>) => {
  const t = useTranslations("Sources");

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>{t("labelField")}</Label>
      <Input
        id={id}
        value={value}
        placeholder={t("labelPlaceholder")}
        aria-invalid={error !== null}
        data-testid="source-label-input"
        onChange={(event) => onChange(event.target.value)}
      />
      {error === null ? null : (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
};
