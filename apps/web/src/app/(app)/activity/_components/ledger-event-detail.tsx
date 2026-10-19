"use client";

import {
  isTransfer,
  type LedgerEvent,
  RECEIPT_CLASSIFICATIONS,
  type ReceiptClassification,
} from "@zk-sats/core";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import { StorageWriteError } from "@/components/storage-write-error";
import { Button, Input } from "@/components/ui";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  useClassifyLedgerEvent,
  usePairLedgerEvents,
  useUnpairLedgerEvent,
} from "@/hooks";
import { formatDate, formatFiat, formatSats, toMinorUnits } from "@/lib";
import {
  formatSignedBtc,
  getFiatAmountMinor,
  getPairCandidates,
  isIncoming,
  isUnpairedTransfer,
} from "../_lib/activity";

const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  dateStyle: "long",
  timeStyle: "short",
};

type LedgerEventDetailProps = {
  event: LedgerEvent | null;
  events: LedgerEvent[];
  onClose: () => void;
};

const DetailRow = ({
  label,
  children,
}: Readonly<{ label: string; children: ReactNode }>) => (
  <div className="flex flex-col gap-1 border-b py-2 last:border-0">
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="text-sm break-words">{children}</dd>
  </div>
);

export const LedgerEventDetail = ({
  event,
  events,
  onClose,
}: Readonly<LedgerEventDetailProps>) => {
  const t = useTranslations("Activity");
  const locale = useLocale();
  const pairMutation = usePairLedgerEvents();
  const unpairMutation = useUnpairLedgerEvent();
  const classifyMutation = useClassifyLedgerEvent();
  const [candidateId, setCandidateId] = useState<string | null>(null);
  const [classification, setClassification] =
    useState<ReceiptClassification | null>(null);
  const [basis, setBasis] = useState("");

  if (event === null) {
    return null;
  }

  const notProvided = (
    <span className="text-muted-foreground">{t("notProvided")}</span>
  );
  const fiatMinor = getFiatAmountMinor(event);
  const candidates = getPairCandidates(event, events);
  const eventClassification =
    event.type === "acquisition" || event.type === "unknownBasisAcquisition"
      ? event.classification
      : null;
  const basisProvenance = isTransfer(event) ? null : event.basisProvenance;
  const pairedEventId = isTransfer(event) ? event.pairedEventId : null;
  const counterpart = candidates.find(
    (candidate) => candidate.id === candidateId,
  );
  const basisValue = Number(basis);
  const canClassify =
    classification !== null &&
    basis.trim() !== "" &&
    Number.isFinite(basisValue) &&
    basisValue >= 0;

  return (
    <Sheet open onOpenChange={(open) => (open ? undefined : onClose())}>
      <SheetContent closeLabel={t("close")} className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{t(`types.${event.type}`)}</SheetTitle>
          <SheetDescription className="sr-only">
            {t("detail.description")}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-4 px-4 pb-6">
          <div className="flex flex-col gap-1">
            {fiatMinor === null ? null : (
              <span
                data-testid="activity-detail-amount"
                className="text-3xl font-semibold tracking-tight tabular-nums"
              >
                {formatFiat(
                  Math.abs(fiatMinor),
                  event.settlementCurrency,
                  locale,
                  {
                    scale: "minor",
                  },
                )}
              </span>
            )}
            <span className="text-sm text-muted-foreground tabular-nums">
              {formatSignedBtc(event.sats, locale, isIncoming(event))}
            </span>
          </div>

          <dl className="flex flex-col">
            <DetailRow label={t("detail.date")}>
              {formatDate(event.occurredAt, locale, DATE_FORMAT)}
            </DetailRow>
            <DetailRow label={t("detail.description")}>
              {event.description ?? notProvided}
            </DetailRow>
            <DetailRow label={t("detail.note")}>
              {event.note ?? notProvided}
            </DetailRow>
            <DetailRow label={t("detail.counterparty")}>
              {event.counterparty ?? notProvided}
            </DetailRow>
            <DetailRow label={t("detail.reference")}>
              {event.externalId ?? notProvided}
            </DetailRow>
            <DetailRow label={t("detail.source")}>
              {event.sourceLabel ?? notProvided}
            </DetailRow>
            <DetailRow label={t("detail.fee")}>
              {event.feeSats === null
                ? notProvided
                : `${formatSats(event.feeSats, locale)} sats`}
            </DetailRow>
            <DetailRow label={t("detail.classification")}>
              {eventClassification === null
                ? notProvided
                : t(`classifications.${eventClassification}`)}
            </DetailRow>
            <DetailRow label={t("detail.basisProvenance")}>
              {basisProvenance === null
                ? notProvided
                : t(`provenance.${basisProvenance}`)}
            </DetailRow>
          </dl>

          {isUnpairedTransfer(event) && candidates.length > 0 ? (
            <div className="flex flex-col gap-3 rounded-lg border p-3">
              <p className="text-sm font-medium">{t("link.title")}</p>
              <Select
                items={candidates.map((candidate) => ({
                  value: candidate.id,
                  label: `${formatDate(candidate.occurredAt, locale, { month: "short", day: "numeric" })} · ${candidate.sourceLabel ?? t("notProvided")} · ${formatSignedBtc(candidate.sats, locale, isIncoming(candidate))}`,
                }))}
                value={candidateId}
                onValueChange={(next) => setCandidateId(next)}
              >
                <SelectTrigger
                  size="sm"
                  aria-label={t("link.select")}
                  data-testid="activity-link-candidate"
                >
                  <SelectValue placeholder={t("link.placeholder")} />
                </SelectTrigger>
                <SelectContent>
                  {candidates.map((candidate) => (
                    <SelectItem key={candidate.id} value={candidate.id}>
                      {`${formatDate(candidate.occurredAt, locale, { month: "short", day: "numeric" })} · ${candidate.sourceLabel ?? t("notProvided")} · ${formatSignedBtc(candidate.sats, locale, isIncoming(candidate))}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                data-testid="activity-link-confirm"
                disabled={counterpart === undefined || pairMutation.isPending}
                onClick={() =>
                  pairMutation.mutate({
                    id: event.id,
                    counterpartId: candidateId ?? "",
                  })
                }
              >
                {t("link.confirm")}
              </Button>
              {pairMutation.isError ? (
                <StorageWriteError testId="activity-link-error" />
              ) : null}
            </div>
          ) : null}

          {event.type === "unknownBasisAcquisition" ? (
            <div className="flex flex-col gap-3 rounded-lg border p-3">
              <p className="text-sm font-medium">{t("classify.title")}</p>
              <Select
                items={RECEIPT_CLASSIFICATIONS.map((value) => ({
                  value,
                  label: t(`classifications.${value}`),
                }))}
                value={classification}
                onValueChange={(next) => setClassification(next)}
              >
                <SelectTrigger
                  size="sm"
                  aria-label={t("classify.reasonLabel")}
                  data-testid="activity-classify-reason"
                >
                  <SelectValue placeholder={t("classify.reasonPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {RECEIPT_CLASSIFICATIONS.map((value) => (
                    <SelectItem key={value} value={value}>
                      {t(`classifications.${value}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                inputMode="decimal"
                value={basis}
                onChange={(changeEvent) => setBasis(changeEvent.target.value)}
                aria-label={t("classify.basisLabel")}
                placeholder={t("classify.basisPlaceholder")}
                data-testid="activity-classify-basis"
              />
              <Button
                size="sm"
                data-testid="activity-classify-confirm"
                disabled={!canClassify || classifyMutation.isPending}
                onClick={() =>
                  classification === null
                    ? undefined
                    : classifyMutation.mutate({
                        id: event.id,
                        classification,
                        basisMinor: toMinorUnits(basisValue, 2),
                      })
                }
              >
                {t("classify.confirm")}
              </Button>
              {classifyMutation.isError ? (
                <StorageWriteError testId="activity-classify-error" />
              ) : null}
            </div>
          ) : null}

          {pairedEventId !== null ? (
            <div className="flex flex-col gap-3">
              <Button
                variant="outline"
                data-testid="activity-unlink"
                disabled={unpairMutation.isPending}
                onClick={() => unpairMutation.mutate({ id: event.id })}
              >
                {t("unlink")}
              </Button>
              {unpairMutation.isError ? (
                <StorageWriteError testId="activity-unlink-error" />
              ) : null}
            </div>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
};
