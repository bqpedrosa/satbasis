"use client";

import {
  type DepositLine,
  type ReconciliationRecord,
  type ReconciliationVisit,
  readReconciliationVisit,
  type Source,
  type StrikeCsvDeposit,
} from "@satbasis/core";
import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "@/components/ui";
import { DialogBody } from "@/components/ui/dialog";
import { useRunStrikeReconciliation, useSourceReconciliation } from "@/hooks";
import { formatDate, formatFiat, formatSats } from "@/lib";
import { SourceDialog } from "./source-dialog";

const CHECKED_FORMAT: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};

const EXPLANATIONS = ["pending", "reserved", "outgoing", "available"] as const;

const EXPLANATION_FIELDS = {
  pending: "pendingSats",
  reserved: "reservedSats",
  outgoing: "outgoingSats",
  available: "availableSats",
} as const;

type SourceReconciliationDialogProps = {
  source: Source;
  onOpenChange: (open: boolean) => void;
};

const depositKey = (line: DepositLine): string => {
  if (line.storedCurrency === null) {
    return "notImported";
  }

  if (line.currencyMatches === false) {
    return "currencyDiffers";
  }

  if (line.amountMatches === false) {
    return "amountDiffers";
  }

  return "matched";
};

export const SourceReconciliationDialog = ({
  source,
  onOpenChange,
}: Readonly<SourceReconciliationDialogProps>) => {
  const t = useTranslations("Sources");
  const locale = useLocale();
  const reconciliation = useSourceReconciliation(source.id);
  const run = useRunStrikeReconciliation();

  const storedRecord =
    reconciliation.status === "settled" ? reconciliation.record : null;
  const deposits: readonly StrikeCsvDeposit[] =
    reconciliation.status === "settled" ? reconciliation.deposits : [];
  const record: ReconciliationRecord | null =
    run.data?.ok === true ? run.data.record : storedRecord;
  const visit: ReconciliationVisit | null =
    record === null ? null : readReconciliationVisit(record, deposits);

  const runState = (): ReactNode => {
    if (run.isPending) {
      return (
        <p data-testid="reconcile-checking" className="text-sm">
          {t("reconcile.checking")}
        </p>
      );
    }

    if (run.isError) {
      return (
        <p data-testid="reconcile-failed" className="text-sm text-destructive">
          {t("reconcile.checkFailed")}
        </p>
      );
    }

    if (run.data === undefined) {
      return null;
    }

    if (run.data.ok) {
      return run.data.stored ? null : (
        <p
          data-testid="reconcile-not-stored"
          className="text-sm text-destructive"
        >
          {t("reconcile.notStored")}
        </p>
      );
    }

    const copy = {
      noKey: "noKey",
      refused: "refused",
      rateLimited: "rateLimited",
      unreachable: "unreachable",
      unusable: "unusableAnswer",
    } as const;

    return (
      <p
        data-testid={`reconcile-${copy[run.data.reason]}`}
        className="text-sm text-destructive"
      >
        {t(`reconcile.${copy[run.data.reason]}`)}
      </p>
    );
  };

  const depositLine = (line: DepositLine): ReactNode => {
    const key = depositKey(line);
    const stored =
      line.storedAmountMinor === null || line.storedCurrency === null
        ? null
        : formatFiat(line.storedAmountMinor, line.storedCurrency, locale, {
            scale: "minor",
          });

    return (
      <li
        key={line.id}
        data-testid={`reconcile-deposit-${key}`}
        className="wrap-anywhere text-sm"
      >
        {t(`reconcile.deposits.${key}`, {
          amount: formatFiat(Number(line.amount), line.currency, locale, {
            scale: "major",
          }),
          stored: stored ?? "",
          storedCurrency: line.storedCurrency ?? "",
        })}
      </li>
    );
  };

  const recordView = (): ReactNode => {
    if (record === null) {
      if (reconciliation.status === "checking") {
        return (
          <p data-testid="reconcile-record-checking" className="text-sm">
            {t("reconcile.checkingRecord")}
          </p>
        );
      }

      if (reconciliation.status === "failed") {
        return (
          <p
            data-testid="reconcile-record-failed"
            className="text-sm text-destructive"
          >
            {t("reconcile.recordFailed")}
          </p>
        );
      }

      return (
        <p data-testid="reconcile-never-checked" className="text-sm">
          {t("reconcile.neverChecked")}
        </p>
      );
    }

    if (visit === null) {
      return null;
    }

    const difference = visit.differenceSats !== 0;

    return (
      <div className="flex min-w-0 flex-col gap-2">
        <p
          data-testid="reconcile-checked-at"
          className="text-xs text-muted-foreground"
        >
          {t("reconcile.checkedAt", {
            date: formatDate(record.checkedAt, locale, CHECKED_FORMAT),
          })}
        </p>
        <p data-testid="reconcile-trading" className="text-sm">
          {t("reconcile.trading", {
            sats: formatSats(record.currentSats, locale),
          })}
        </p>
        <p data-testid="reconcile-stack-total" className="text-sm">
          {t("reconcile.stackTotal", {
            sats: formatSats(visit.stackTotalSats, locale),
          })}
        </p>
        {record.stacks.length === 0 ? null : (
          <ul data-testid="reconcile-stacks" className="flex flex-col gap-1">
            {record.stacks.map((stack) => (
              <li
                key={`${stack.name}:${stack.sats}`}
                data-testid="reconcile-stack"
                className="wrap-anywhere text-sm"
              >
                {t("reconcile.stackLine", {
                  name: stack.name,
                  sats: formatSats(stack.sats, locale),
                })}
              </li>
            ))}
          </ul>
        )}
        <p data-testid="reconcile-ledger" className="text-sm">
          {t("reconcile.ledger", {
            sats: formatSats(record.ledgerSats, locale),
          })}
        </p>
        <p data-testid="reconcile-exchange" className="text-sm">
          {t("reconcile.exchange", {
            sats: formatSats(visit.exchangeTotalSats, locale),
          })}
        </p>
        {difference ? (
          <p
            data-testid="reconcile-difference"
            className="text-sm text-destructive"
          >
            {t(
              visit.differenceSats > 0
                ? "reconcile.difference"
                : "reconcile.differenceNegative",
              {
                sats: formatSats(Math.abs(visit.differenceSats), locale),
              },
            )}
          </p>
        ) : (
          <p data-testid="reconcile-match" className="text-sm">
            {t("reconcile.match")}
          </p>
        )}
        {difference ? (
          <ul data-testid="reconcile-explain" className="flex flex-col gap-1">
            {EXPLANATIONS.map((name) => (
              <li
                key={name}
                data-testid={`reconcile-explain-${name}`}
                className="text-xs text-muted-foreground"
              >
                {t(`reconcile.explain.${name}`, {
                  sats: formatSats(record[EXPLANATION_FIELDS[name]], locale),
                })}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-col gap-1">
          <p className="text-xs text-muted-foreground">
            {t("reconcile.deposits.title")}
          </p>
          {visit.deposits.length === 0 ? (
            <p data-testid="reconcile-deposits-none" className="text-sm">
              {t("reconcile.deposits.none")}
            </p>
          ) : (
            <ul
              data-testid="reconcile-deposits"
              className="flex flex-col gap-1"
            >
              {visit.deposits.map(depositLine)}
            </ul>
          )}
        </div>
      </div>
    );
  };

  return (
    <SourceDialog
      testId="source-reconciliation-dialog"
      closeLabel={t("close")}
      title={t("reconcile.title", { label: source.label })}
      description={t("reconcile.description")}
      onOpenChange={onOpenChange}
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
        <div className="flex shrink-0 flex-col items-start gap-2">
          <Button
            type="button"
            size="sm"
            data-testid="reconcile-run"
            disabled={run.isPending}
            onClick={() => run.mutate({ sourceId: source.id })}
          >
            {run.data === undefined
              ? t("reconcile.run")
              : t("reconcile.runAgain")}
          </Button>
          {runState()}
        </div>
        <DialogBody>{recordView()}</DialogBody>
      </div>
    </SourceDialog>
  );
};
