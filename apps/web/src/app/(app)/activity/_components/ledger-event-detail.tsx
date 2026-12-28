"use client";

import {
  type Currency,
  estimateBasisAt,
  type FxSeries,
  fxFactorForRate,
  fxPointAtOrBefore,
  isOpenOutflow,
  isTransfer,
  type LedgerEvent,
  opensNullBasisLot,
  type PriceSeries,
  priceAtOrBefore,
  RECEIPT_CLASSIFICATIONS,
  type ReceiptClassification,
  readMovement,
  redecideReceiptForGroup,
  type Source,
  SUPPORTED_CURRENCIES,
  type TransferEvent,
  type TransferGroup,
  usableFxPoints,
  usablePrices,
} from "@satbasis/core";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { StorageWriteError } from "@/components/storage-write-error";
import { Button, Input } from "@/components/ui";
import { Checkbox } from "@/components/ui/checkbox";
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
  useDeclareDisposal,
  useEditLedgerEventText,
  useGroupLedgerEvents,
  useGroupSummary,
  usePairLedgerEvents,
  useReassignLedgerEvent,
  useUngroupLedgerEvent,
  useUnpairLedgerEvent,
} from "@/hooks";
import {
  formatDate,
  formatFiat,
  formatFxRate,
  formatSats,
  toMinorUnits,
} from "@/lib";
import {
  balancesSingly,
  formatSignedBtc,
  getFiatAmountMinor,
  getGroupCandidates,
  getPairCandidates,
  groupMembership,
  isIncoming,
  isOpenTransfer,
  isSourceRemoved,
  isTransferWithoutRecordedCounterpart,
  type ResidueReading,
} from "../_lib/activity";
import { DeleteLedgerEventDialog } from "./delete-ledger-event-dialog";
import { EditLedgerEventText } from "./edit-ledger-event-text";
import { ReassignLedgerEvent } from "./reassign-ledger-event";
import { SignedBtcAmount } from "./signed-btc-amount";

const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  dateStyle: "long",
  timeStyle: "short",
};

const sheetPopupOf = (element: HTMLElement | null): HTMLElement | null =>
  element?.closest<HTMLElement>('[data-slot="sheet-content"]') ?? null;

type LedgerEventDetailProps = {
  event: LedgerEvent | null;
  events: LedgerEvent[];
  groups: readonly TransferGroup[];
  storedSources: readonly Source[] | null;
  residue: ResidueReading | null;
  displayCurrency?: Currency;
  prices?: PriceSeries;
  fx?: FxSeries;
  isDeletePending: boolean;
  isDeleteError: boolean;
  onDelete: (id: string) => void;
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

const InputRows = ({
  testId,
  title,
  children,
}: Readonly<{ testId: string; title: string; children: ReactNode }>) => (
  <div data-testid={testId} className="flex flex-col gap-2">
    <p className="text-sm font-medium">{title}</p>
    <dl className="flex flex-col">{children}</dl>
  </div>
);

const asGroupMember = (event: LedgerEvent): TransferEvent | null => {
  if (isTransfer(event)) {
    return event.pairedEventId === null ? event : null;
  }

  return event.type === "unknownBasisAcquisition"
    ? redecideReceiptForGroup(event, event.updatedAt)
    : null;
};

export const LedgerEventDetail = ({
  event,
  events,
  groups,
  storedSources,
  residue,
  displayCurrency,
  prices,
  fx,
  isDeletePending,
  isDeleteError,
  onDelete,
  onClose,
}: Readonly<LedgerEventDetailProps>) => {
  const t = useTranslations("Activity");
  const locale = useLocale();
  const pairMutation = usePairLedgerEvents();
  const unpairMutation = useUnpairLedgerEvent();
  const declareDisposalMutation = useDeclareDisposal();
  const classifyMutation = useClassifyLedgerEvent();
  const groupMutation = useGroupLedgerEvents();
  const ungroupMutation = useUngroupLedgerEvent();
  const reassignMutation = useReassignLedgerEvent();
  const editMutation = useEditLedgerEventText();
  const [candidateId, setCandidateId] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [classification, setClassification] =
    useState<ReceiptClassification | null>(null);
  const [basis, setBasis] = useState("");
  const sheetHeaderRef = useRef<HTMLDivElement>(null);
  const eventId = event?.id ?? null;
  const group =
    event === null ? null : (groupMembership(groups).get(event.id) ?? null);
  const summary = useGroupSummary(group?.id ?? null).summary;

  useEffect(() => {
    if (eventId === null) {
      return;
    }

    const popup = sheetPopupOf(sheetHeaderRef.current);

    if (popup !== null) {
      popup.scrollTop = 0;
    }
  }, [eventId]);

  if (event === null) {
    return null;
  }

  const notProvided = (
    <span className="text-muted-foreground">{t("notProvided")}</span>
  );
  const fiatMinor = getFiatAmountMinor(event);
  const pairCandidates = getPairCandidates(event, events, groups);
  const groupCandidates = getGroupCandidates(event, events, groups);
  const offersGrouping =
    isOpenTransfer(event) &&
    groupCandidates.length > 0 &&
    !balancesSingly(event, pairCandidates);
  const selectedCandidates = groupCandidates.filter((candidate) =>
    selection.includes(candidate.id),
  );
  const selectedMembers = [
    asGroupMember(event),
    ...selectedCandidates.map(asGroupMember),
  ].filter((member): member is TransferEvent => member !== null);
  const reading =
    selectedMembers.length > 1
      ? readMovement(selectedMembers)
      : {
          outcome: "accepted" as const,
          outflowSats: 0,
          outflowNetSats: 0,
          inflowSats: 0,
          unplacedSats: 0,
        };
  const eventClassification =
    event.type === "acquisition" || event.type === "unknownBasisAcquisition"
      ? event.classification
      : null;
  const basisProvenance = isTransfer(event) ? null : event.basisProvenance;
  const display =
    displayCurrency ??
    SUPPORTED_CURRENCIES.find(
      (candidate): candidate is Currency =>
        candidate === event.settlementCurrency,
    );
  const fxPoint =
    fx === undefined ||
    display === undefined ||
    fiatMinor === null ||
    basisProvenance === "estimated" ||
    event.settlementCurrency === display
      ? null
      : fxPointAtOrBefore(usableFxPoints(fx.points), event.occurredAt);
  const convertedPoint =
    fx === undefined || display === undefined || fxPoint === null
      ? null
      : fxFactorForRate(fxPoint.rate, fx, event.settlementCurrency, display) ===
          null
        ? null
        : fxPoint;
  const usablePricePoints =
    prices === undefined ? [] : usablePrices(prices.points);
  const pricePoint =
    prices === undefined || display === undefined
      ? null
      : priceAtOrBefore(usablePricePoints, event.occurredAt);
  const recomputedEstimate =
    prices === undefined || display === undefined
      ? { kind: "unknown" as const }
      : estimateBasisAt(
          event.sats,
          event.occurredAt,
          usablePricePoints,
          display,
        );
  const isStoredEstimate =
    basisProvenance === "estimated" && fiatMinor !== null;
  const isDerivedEstimate =
    !isTransfer(event) &&
    event.type === "unknownBasisAcquisition" &&
    fiatMinor === null;
  const isUnresolvedInflow = opensNullBasisLot(event, events, groups);
  const estimatedAmountMinor = isStoredEstimate
    ? Math.abs(fiatMinor)
    : recomputedEstimate.kind === "estimated"
      ? recomputedEstimate.basisMinor
      : null;
  const showsEstimatePrice =
    pricePoint !== null &&
    recomputedEstimate.kind === "estimated" &&
    (isDerivedEstimate ||
      isUnresolvedInflow ||
      (isStoredEstimate &&
        recomputedEstimate.basisMinor === Math.abs(fiatMinor)));
  const showsEstimate =
    display !== undefined &&
    estimatedAmountMinor !== null &&
    (isStoredEstimate || isDerivedEstimate || isUnresolvedInflow);
  const pairedEventId = isTransfer(event) ? event.pairedEventId : null;
  const counterpart = pairCandidates.find(
    (candidate) => candidate.id === candidateId,
  );
  const selectedLink =
    counterpart === undefined || !isTransfer(event)
      ? null
      : readMovement([event, counterpart]);
  const basisValue = Number(basis);
  const canClassify =
    classification !== null &&
    basis.trim() !== "" &&
    Number.isFinite(basisValue) &&
    basisValue >= 0;
  const outflowIds = selectedMembers
    .filter((member) => member.type === "selfTransferOut")
    .map((member) => member.id);
  const inflowIds = selectedMembers
    .filter((member) => member.type === "selfTransferIn")
    .map((member) => member.id);
  const canGroup =
    selection.length > 0 &&
    reading.outcome === "accepted" &&
    outflowIds.length > 0 &&
    inflowIds.length > 0;

  const handleToggle = (id: string): void => {
    setSelection((current) =>
      current.includes(id)
        ? current.filter((candidate) => candidate !== id)
        : [...current, id],
    );
  };

  return (
    <Sheet open onOpenChange={(open) => (open ? undefined : onClose())}>
      <SheetContent
        closeLabel={t("close")}
        className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-sm"
        initialFocus={() => {
          const popup = sheetPopupOf(sheetHeaderRef.current);

          if (popup !== null) {
            popup.scrollTop = 0;
          }

          return popup;
        }}
      >
        <SheetHeader ref={sheetHeaderRef}>
          <SheetTitle>{t(`types.${event.type}`)}</SheetTitle>
          <SheetDescription className="sr-only">
            {t("detail.description")}
          </SheetDescription>
        </SheetHeader>

        <div className="flex flex-col gap-4 px-4 pb-6">
          <div className="flex flex-col gap-1">
            {fiatMinor === null ? (
              <span
                data-testid="activity-detail-amount-missing"
                className="text-sm text-muted-foreground"
              >
                {t("detail.amountNotRecorded")}
              </span>
            ) : (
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
              <SignedBtcAmount
                sats={event.sats}
                locale={locale}
                incoming={isIncoming(event)}
              />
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
              {event.sourceLabel === null
                ? notProvided
                : isSourceRemoved(event.sourceId, storedSources)
                  ? t("removedSource", { label: event.sourceLabel })
                  : event.sourceLabel}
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

          {convertedPoint === null ||
          display === undefined ||
          fiatMinor === null ? null : (
            <InputRows
              testId="activity-detail-converted"
              title={t("detail.convertedTitle")}
            >
              <DetailRow label={t("detail.convertedAmount")}>
                {formatFiat(
                  Math.abs(fiatMinor),
                  event.settlementCurrency,
                  locale,
                  {
                    scale: "minor",
                  },
                )}
              </DetailRow>
              <DetailRow label={t("detail.fxRate")}>
                {t("detail.fxRateValue", {
                  rate: formatFxRate(convertedPoint.rate, locale),
                  date: formatDate(convertedPoint.timestamp, locale, {
                    dateStyle: "medium",
                  }),
                })}
              </DetailRow>
            </InputRows>
          )}

          {showsEstimate &&
          display !== undefined &&
          estimatedAmountMinor !== null ? (
            <InputRows
              testId="activity-detail-estimated"
              title={t("detail.estimatedTitle")}
            >
              <DetailRow label={t("detail.estimatedSats")}>
                {`${formatSats(event.sats, locale)} sats`}
              </DetailRow>
              <DetailRow label={t("detail.estimatedDate")}>
                {formatDate(event.occurredAt, locale, DATE_FORMAT)}
              </DetailRow>
              {showsEstimatePrice && pricePoint !== null ? (
                <DetailRow label={t("detail.estimatedPrice")}>
                  {formatFiat(pricePoint.price, display, locale, {
                    scale: "major",
                  })}
                </DetailRow>
              ) : null}
              <DetailRow label={t("detail.estimatedAmount")}>
                {formatFiat(estimatedAmountMinor, display, locale, {
                  scale: "minor",
                })}
              </DetailRow>
            </InputRows>
          ) : null}

          {residue === null ? null : (
            <p
              data-testid="activity-detail-residue"
              className="text-sm text-muted-foreground"
            >
              {t("detail.residue", {
                spentSats: formatSats(residue.spentSats, locale),
                ownSats: formatSats(residue.ownSats, locale),
                feeSats: formatSats(residue.feeSats, locale),
              })}
            </p>
          )}

          <div
            data-testid="activity-entry-actions"
            className="flex flex-col gap-3 rounded-lg border p-3"
          >
            {storedSources === null ? null : (
              <ReassignLedgerEvent
                sources={storedSources}
                currentSourceId={event.sourceId}
                onConfirm={(sourceId) =>
                  reassignMutation.mutate({ id: event.id, sourceId })
                }
                isPending={reassignMutation.isPending}
                isError={reassignMutation.isError}
              />
            )}
            <EditLedgerEventText
              note={event.note}
              counterparty={event.counterparty}
              onSave={(values) =>
                editMutation.mutateAsync({ id: event.id, ...values })
              }
              isPending={editMutation.isPending}
              isError={editMutation.isError}
            />
            <Button
              variant="outline"
              size="sm"
              data-testid="activity-delete-open"
              disabled={isDeletePending}
              onClick={() => setDeleteOpen(true)}
            >
              {t("delete.action")}
            </Button>
            {deleteOpen ? (
              <DeleteLedgerEventDialog
                onOpenChange={setDeleteOpen}
                onConfirm={() => onDelete(event.id)}
                isPending={isDeletePending}
                isError={isDeleteError}
              />
            ) : null}
          </div>

          {group === null ? null : (
            <div className="flex flex-col gap-3 rounded-lg border p-3">
              <p className="text-sm font-medium">{t("group.saved")}</p>
              <p className="text-sm text-muted-foreground">
                {t("group.members", {
                  outflows: group.outflowEventIds.length,
                  inflows: group.inflowEventIds.length,
                })}
              </p>
              {summary === null ? null : (
                <dl className="flex flex-col">
                  <DetailRow label={t("group.outflows")}>
                    {`${formatSats(summary.outflowNetSats, locale)} sats`}
                  </DetailRow>
                  <DetailRow label={t("group.inflows")}>
                    {`${formatSats(summary.inflowSats, locale)} sats`}
                  </DetailRow>
                  <DetailRow label={t("group.unplaced")}>
                    {`${formatSats(summary.unplacedSats, locale)} sats`}
                  </DetailRow>
                  <DetailRow label={t("group.unplacedBasis")}>
                    {summary.unplacedSats === 0
                      ? t("group.noResidual")
                      : summary.unplacedBasisMinor === null
                        ? t("group.basisUnknown")
                        : formatFiat(
                            summary.unplacedBasisMinor,
                            event.settlementCurrency,
                            locale,
                            { scale: "minor" },
                          )}
                  </DetailRow>
                </dl>
              )}
              <Button
                variant="outline"
                data-testid="activity-ungroup"
                disabled={ungroupMutation.isPending}
                onClick={() => ungroupMutation.mutate({ groupId: group.id })}
              >
                {t("ungroup")}
              </Button>
              {ungroupMutation.isError ? (
                <StorageWriteError testId="activity-ungroup-error" />
              ) : null}
            </div>
          )}

          {isTransferWithoutRecordedCounterpart(event) &&
          pairCandidates.length > 0 ? (
            <div className="flex flex-col gap-3 rounded-lg border p-3">
              <p className="text-sm font-medium">{t("link.title")}</p>
              <Select
                items={pairCandidates.map((candidate) => ({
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
                  {pairCandidates.map((candidate) => (
                    <SelectItem key={candidate.id} value={candidate.id}>
                      {`${formatDate(candidate.occurredAt, locale, { month: "short", day: "numeric" })} · ${candidate.sourceLabel ?? t("notProvided")} · ${formatSignedBtc(candidate.sats, locale, isIncoming(candidate))}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedLink?.outcome === "refused" ? (
                <p
                  data-testid="activity-link-excess"
                  className="text-sm text-destructive"
                >
                  {t("link.excess", {
                    sats: formatSats(selectedLink.excessSats, locale),
                  })}
                </p>
              ) : null}
              <Button
                size="sm"
                data-testid="activity-link-confirm"
                disabled={
                  counterpart === undefined ||
                  selectedLink?.outcome === "refused" ||
                  pairMutation.isPending
                }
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

          {isOpenOutflow(event) ? (
            <div className="flex flex-col gap-3 rounded-lg border p-3">
              <p className="text-sm font-medium">
                {t("declareDisposal.title")}
              </p>
              <p className="text-sm text-muted-foreground">
                {t("declareDisposal.description")}
              </p>
              <Button
                variant="outline"
                size="sm"
                data-testid="activity-declare-disposal"
                disabled={declareDisposalMutation.isPending}
                onClick={() => declareDisposalMutation.mutate({ id: event.id })}
              >
                {t("declareDisposal.action")}
              </Button>
              {declareDisposalMutation.isError ? (
                <StorageWriteError testId="activity-declare-disposal-error" />
              ) : null}
            </div>
          ) : null}

          {offersGrouping ? (
            <div className="flex flex-col gap-3 rounded-lg border p-3">
              <p className="text-sm font-medium">{t("group.title")}</p>
              <p className="text-sm text-muted-foreground">
                {t("group.description")}
              </p>
              <ul className="flex flex-col gap-2">
                {groupCandidates.map((candidate) => (
                  <li key={candidate.id} className="flex items-start gap-2">
                    <Checkbox
                      id={`group-${candidate.id}`}
                      data-testid="activity-group-candidate"
                      checked={selection.includes(candidate.id)}
                      onCheckedChange={() => handleToggle(candidate.id)}
                    />
                    <label
                      htmlFor={`group-${candidate.id}`}
                      className="text-sm"
                    >
                      {`${formatDate(candidate.occurredAt, locale, { month: "short", day: "numeric" })} · ${candidate.sourceLabel ?? t("notProvided")} · ${formatSignedBtc(candidate.sats, locale, isIncoming(candidate))}`}
                    </label>
                  </li>
                ))}
              </ul>
              <p
                data-testid="activity-group-sums"
                className="text-sm tabular-nums"
              >
                {t("group.sums", {
                  outflows: formatSats(reading.outflowNetSats, locale),
                  inflows: formatSats(reading.inflowSats, locale),
                })}
              </p>
              {reading.outcome === "refused" ? (
                <p
                  data-testid="activity-group-excess"
                  className="text-sm text-destructive"
                >
                  {t("group.excess", {
                    sats: formatSats(reading.excessSats, locale),
                  })}
                </p>
              ) : null}
              {reading.outcome === "accepted" &&
              reading.unplacedSats > 0 &&
              outflowIds.length > 0 &&
              inflowIds.length > 0 ? (
                <p
                  data-testid="activity-group-residual"
                  className="text-sm text-muted-foreground"
                >
                  {t("group.residual", {
                    sats: formatSats(reading.unplacedSats, locale),
                  })}
                </p>
              ) : null}
              <Button
                size="sm"
                data-testid="activity-group-confirm"
                disabled={!canGroup || groupMutation.isPending}
                onClick={() => groupMutation.mutate({ outflowIds, inflowIds })}
              >
                {t("group.confirm")}
              </Button>
              {groupMutation.isError ? (
                <StorageWriteError testId="activity-group-error" />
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
              <p
                className="text-sm text-muted-foreground"
                data-testid="activity-unlink-consequence"
              >
                {t("unlinkConsequence")}
              </p>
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
