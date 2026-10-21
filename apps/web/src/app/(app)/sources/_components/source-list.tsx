"use client";

import { type Source, scanFailureCodeSchema } from "@zk-sats/core";
import { Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  Badge,
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { formatDate } from "@/lib";
import { STATUS_VARIANTS } from "../_lib/sources";

const SYNCED_FORMAT: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};

type SourceListProps = {
  sources: Source[];
  onRemove: (source: Source) => void;
};

export const SourceList = ({
  sources,
  onRemove,
}: Readonly<SourceListProps>) => {
  const t = useTranslations("Sources");
  const locale = useLocale();
  const describeError = (code: string): string => {
    const failure = scanFailureCodeSchema.safeParse(code);

    return failure.success ? t(`wallet.failure.${failure.data}`) : code;
  };

  return (
    <Table data-testid="sources-table">
      <TableHeader>
        <TableRow>
          <TableHead>{t("columns.label")}</TableHead>
          <TableHead>{t("columns.kind")}</TableHead>
          <TableHead>{t("columns.status")}</TableHead>
          <TableHead>{t("columns.lastSynced")}</TableHead>
          <TableHead className="text-right">{t("columns.actions")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sources.map((source) => (
          <TableRow key={source.id} data-testid="source-row">
            <TableCell className="font-medium">{source.label}</TableCell>
            <TableCell className="text-muted-foreground">
              {t(`kinds.${source.kind}`)}
            </TableCell>
            <TableCell>
              <Badge variant={STATUS_VARIANTS[source.status]}>
                {t(`statuses.${source.status}`)}
              </Badge>
              {source.lastError === null ? null : (
                <p
                  data-testid="source-error"
                  className="mt-1 text-xs text-destructive"
                >
                  {t("lastError", {
                    message: describeError(source.lastError),
                  })}
                </p>
              )}
            </TableCell>
            <TableCell className="text-muted-foreground">
              {source.lastSyncedAt === null
                ? t("neverSynced")
                : formatDate(source.lastSyncedAt, locale, SYNCED_FORMAT)}
            </TableCell>
            <TableCell className="text-right">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                data-testid="source-remove"
                aria-label={t("remove", { label: source.label })}
                onClick={() => onRemove(source)}
              >
                <Trash2 className="size-4" aria-hidden="true" />
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
};
