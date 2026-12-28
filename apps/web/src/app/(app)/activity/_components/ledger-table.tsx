"use client";

import type { LedgerOrder, Source } from "@satbasis/core";
import { ArrowDown, ArrowUp } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import {
  Badge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { cn, formatDate, formatSignedDelta } from "@/lib";
import {
  getFiatAmountMinor,
  isIncoming,
  isSourceRemoved,
  type LedgerMovement,
} from "../_lib/activity";
import { SignedBtcAmount } from "./signed-btc-amount";

const PINNED_ROW_CLASS =
  "bg-background hover:bg-[color-mix(in_oklch,var(--muted)_50%,var(--background))] has-aria-expanded:bg-[color-mix(in_oklch,var(--muted)_50%,var(--background))]";

const PINNED_HEAD_CLASS =
  "sticky left-0 z-20 shadow-[inset_-1px_0_0_0_var(--border)] bg-inherit";

const PINNED_CELL_CLASS =
  "sticky left-0 z-10 shadow-[inset_-1px_0_0_0_var(--border)] bg-inherit";

const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
};

type LedgerTableProps = {
  movements: LedgerMovement[];
  storedSources: readonly Source[] | null;
  order: LedgerOrder;
  onToggleOrder: () => void;
  onSelect: (id: string) => void;
};

export const LedgerTable = ({
  movements,
  storedSources,
  order,
  onToggleOrder,
  onSelect,
}: Readonly<LedgerTableProps>) => {
  const t = useTranslations("Activity");
  const locale = useLocale();

  const qualify = (label: string, sourceId: string | null): string =>
    isSourceRemoved(sourceId, storedSources)
      ? t("removedSource", { label })
      : label;

  return (
    <Table data-testid="activity-table">
      <TableHeader>
        <TableRow className={PINNED_ROW_CLASS}>
          <TableHead
            className={PINNED_HEAD_CLASS}
            aria-sort={order === "asc" ? "ascending" : "descending"}
          >
            <button
              type="button"
              data-testid="activity-sort-date"
              aria-label={t("sort.toggle")}
              className="inline-flex cursor-pointer items-center gap-1 rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={onToggleOrder}
            >
              {t("columns.date")}
              {order === "asc" ? (
                <ArrowUp className="size-3.5" aria-hidden="true" />
              ) : (
                <ArrowDown className="size-3.5" aria-hidden="true" />
              )}
            </button>
          </TableHead>
          <TableHead>{t("columns.type")}</TableHead>
          <TableHead className="text-right">{t("columns.amount")}</TableHead>
          <TableHead className="text-right">{t("columns.btc")}</TableHead>
          <TableHead>{t("columns.description")}</TableHead>
          <TableHead>{t("columns.source")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {movements.map((movement) => {
          const { event, counterpart } = movement;
          const fiatMinor = getFiatAmountMinor(event);
          const incoming = isIncoming(event);
          const fromEvent =
            event.type === "selfTransferIn" &&
            counterpart?.type === "selfTransferOut"
              ? counterpart
              : event;
          const toEvent = fromEvent === event ? counterpart : event;

          return (
            <TableRow
              key={movement.key}
              data-testid="activity-row"
              className={cn("cursor-pointer", PINNED_ROW_CLASS)}
              onClick={() => onSelect(event.id)}
            >
              <TableCell className={PINNED_CELL_CLASS}>
                <button
                  type="button"
                  data-testid="activity-row-open"
                  className="cursor-pointer rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={(clickEvent) => {
                    clickEvent.stopPropagation();
                    onSelect(event.id);
                  }}
                >
                  {formatDate(event.occurredAt, locale, DATE_FORMAT)}
                </button>
              </TableCell>
              <TableCell>
                <span className="flex items-center gap-2">
                  {t(`types.${event.type}`)}
                  {movement.group !== null ? (
                    <Badge variant="secondary">{t("grouped")}</Badge>
                  ) : null}
                  {movement.pairingStatus !== null ? (
                    <Badge
                      variant={
                        movement.pairingStatus === "paired"
                          ? "secondary"
                          : "outline"
                      }
                    >
                      {t(movement.pairingStatus)}
                    </Badge>
                  ) : null}
                </span>
              </TableCell>
              <TableCell
                className={cn(
                  "text-right tabular-nums",
                  fiatMinor !== null &&
                    fiatMinor > 0 &&
                    "text-emerald-600 dark:text-emerald-500",
                )}
              >
                {fiatMinor === null ? (
                  <span className="text-muted-foreground">{t("noAmount")}</span>
                ) : (
                  formatSignedDelta(fiatMinor, locale, {
                    unit: "fiat",
                    currency: event.settlementCurrency,
                    scale: "minor",
                  })
                )}
              </TableCell>
              <TableCell
                className={cn(
                  "text-right tabular-nums",
                  incoming && "text-emerald-600 dark:text-emerald-500",
                )}
              >
                <SignedBtcAmount
                  sats={event.sats}
                  locale={locale}
                  incoming={incoming}
                />
              </TableCell>
              <TableCell className="max-w-[16rem] truncate text-muted-foreground">
                {event.description ??
                  counterpart?.description ??
                  t("notProvided")}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {event.sourceLabel === null
                  ? t("notProvided")
                  : counterpart?.sourceLabel
                    ? t("pairedSource", {
                        from: qualify(
                          fromEvent.sourceLabel ?? "",
                          fromEvent.sourceId,
                        ),
                        to: qualify(
                          toEvent?.sourceLabel ?? "",
                          toEvent?.sourceId ?? null,
                        ),
                      })
                    : qualify(event.sourceLabel, event.sourceId)}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
};
