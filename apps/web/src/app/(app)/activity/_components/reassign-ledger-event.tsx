"use client";

import type { Source } from "@satbasis/core";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { StorageWriteError } from "@/components/storage-write-error";
import { Button } from "@/components/ui";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type ReassignLedgerEventProps = {
  sources: readonly Source[];
  currentSourceId: string | null;
  onConfirm: (sourceId: string) => void;
  isPending: boolean;
  isError: boolean;
};

export const ReassignLedgerEvent = ({
  sources,
  currentSourceId,
  onConfirm,
  isPending,
  isError,
}: Readonly<ReassignLedgerEventProps>) => {
  const t = useTranslations("Activity");
  const [sourceId, setSourceId] = useState<string | null>(null);
  const targets = sources.filter((source) => source.id !== currentSourceId);

  if (targets.length === 0) {
    return (
      <p
        data-testid="activity-reassign-no-targets"
        className="text-sm text-muted-foreground"
      >
        {t("reassign.noTargets")}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">{t("reassign.label")}</span>
      <Select
        items={targets.map((source) => ({
          value: source.id,
          label: source.label,
        }))}
        value={sourceId}
        onValueChange={(next) => setSourceId(next)}
      >
        <SelectTrigger
          size="sm"
          aria-label={t("reassign.label")}
          data-testid="activity-reassign-select"
        >
          <SelectValue placeholder={t("reassign.placeholder")} />
        </SelectTrigger>
        <SelectContent>
          {targets.map((source) => (
            <SelectItem key={source.id} value={source.id}>
              {source.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        size="sm"
        variant="outline"
        data-testid="activity-reassign-confirm"
        disabled={sourceId === null || isPending}
        onClick={() => (sourceId === null ? undefined : onConfirm(sourceId))}
      >
        {t("reassign.confirm")}
      </Button>
      {isError ? <StorageWriteError testId="activity-reassign-error" /> : null}
    </div>
  );
};
