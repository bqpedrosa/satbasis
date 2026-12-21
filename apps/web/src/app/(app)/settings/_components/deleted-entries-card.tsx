"use client";

import { useLocale, useTranslations } from "next-intl";
import { StateAlert } from "@/components/state-alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { useDeletedEvents } from "@/hooks";
import { formatDate, formatSats } from "@/lib";

const DATE_OPTIONS: Intl.DateTimeFormatOptions = { dateStyle: "medium" };

export const DeletedEntriesCard = () => {
  const t = useTranslations("Settings.deletedEntries");
  const typeT = useTranslations("Activity.types");
  const locale = useLocale();
  const { data, isError, isPending } = useDeletedEvents();
  const rows = [...(data ?? [])].sort(
    (left, right) =>
      right.deletedAt - left.deletedAt || left.id.localeCompare(right.id),
  );

  return (
    <Card data-testid="settings-deleted-entries">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {isPending ? null : isError ? (
          <StateAlert
            testId="settings-deleted-entries-error"
            message={t("error")}
            className="text-xs text-destructive"
          />
        ) : rows.length === 0 ? (
          <p
            data-testid="settings-deleted-entries-empty"
            className="text-sm text-muted-foreground"
          >
            {t("empty")}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.deletedAt")}</TableHead>
                <TableHead>{t("columns.occurredAt")}</TableHead>
                <TableHead>{t("columns.type")}</TableHead>
                <TableHead>{t("columns.sats")}</TableHead>
                <TableHead>{t("columns.source")}</TableHead>
                <TableHead>{t("columns.description")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} data-testid="deleted-entry-row">
                  <TableCell data-testid="deleted-entry-deleted-at">
                    {formatDate(row.deletedAt, locale, DATE_OPTIONS)}
                  </TableCell>
                  <TableCell data-testid="deleted-entry-occurred-at">
                    {row.occurredAt === undefined
                      ? t("unrecorded")
                      : formatDate(row.occurredAt, locale, DATE_OPTIONS)}
                  </TableCell>
                  <TableCell data-testid="deleted-entry-type">
                    {row.type === undefined ? t("unrecorded") : typeT(row.type)}
                  </TableCell>
                  <TableCell data-testid="deleted-entry-sats">
                    {row.sats === undefined
                      ? t("unrecorded")
                      : `${formatSats(row.sats, locale)} sats`}
                  </TableCell>
                  <TableCell data-testid="deleted-entry-source">
                    {row.sourceLabel == null
                      ? t("notProvided")
                      : row.sourceLabel}
                  </TableCell>
                  <TableCell data-testid="deleted-entry-description">
                    {row.description == null
                      ? t("notProvided")
                      : row.description}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
};
