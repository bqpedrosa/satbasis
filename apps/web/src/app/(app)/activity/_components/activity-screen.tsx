"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { ScreenErrorCard } from "@/components/screen-error-card";
import { Button } from "@/components/ui";
import {
  useDeleteLedgerEvent,
  useFxSeries,
  useLedgerCounterparts,
  useLedgerGroups,
  usePriceSeries,
  useSources,
  useUnderivedSpends,
} from "@/hooks";
import { useLedgerEvents } from "@/hooks/use-ledger-events";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { usePreferences } from "@/hooks/use-preferences";
import { buildLedgerMovements, residueOf } from "../_lib/activity";
import { useActivityFilters } from "../_lib/use-activity-filters";
import { ActivityPagination } from "./activity-pagination";
import { LedgerBasisFilter } from "./ledger-basis-filter";
import { LedgerDateFilter } from "./ledger-date-filter";
import { LedgerEventDetail } from "./ledger-event-detail";
import { LedgerSourceFilter } from "./ledger-source-filter";
import { LedgerTable } from "./ledger-table";
import { LedgerTableSkeleton } from "./ledger-table-skeleton";
import { LedgerTypeFilter } from "./ledger-type-filter";

export const ActivityScreen = () => {
  const t = useTranslations("Activity");
  const isOnline = useOnlineStatus();
  const {
    basis,
    ids,
    type,
    sourceId: rawSourceId,
    order,
    page,
    from,
    to,
    fromMs,
    toMs,
    setBasis,
    setType,
    setSourceId,
    setFrom,
    setTo,
    toggleOrder,
    setPage,
  } = useActivityFilters();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const clampedRef = useRef<string | null>(null);
  const storedSources = useSources().data ?? null;
  const sourceId =
    rawSourceId === null ||
    storedSources === null ||
    storedSources.some((source) => source.id === rawSourceId)
      ? rawSourceId
      : null;
  const idsKey = ids === null ? "all" : JSON.stringify(ids);
  const { data, isPending, isError, refetch, totalPages } = useLedgerEvents({
    basis,
    ids,
    type,
    sourceId,
    from: fromMs,
    to: toMs,
    order,
    page,
  });

  useEffect(() => {
    if (data === undefined || page <= totalPages) {
      return;
    }

    const key = `${basis ?? "all"}:${idsKey}:${type ?? "all"}:${sourceId ?? "all"}:${fromMs ?? "all"}:${toMs ?? "all"}:${order}:${page}:${totalPages}`;

    if (clampedRef.current === key) {
      return;
    }

    clampedRef.current = key;
    setPage(totalPages);
  }, [
    basis,
    data,
    fromMs,
    idsKey,
    order,
    page,
    setPage,
    sourceId,
    toMs,
    totalPages,
    type,
  ]);

  const handlePageChange = (next: number) => setPage(next);
  const { groups } = useLedgerGroups();
  const counterparts = useLedgerCounterparts(data?.data ?? [], groups);
  const underivedSpends = useUnderivedSpends();
  const {
    deletedEvent,
    undoRefused,
    handleDelete,
    handleUndo,
    isUndoPending,
    deleteMutation,
  } = useDeleteLedgerEvent();
  const preferences = usePreferences();
  const priceSeries = usePriceSeries(preferences.currency);
  const fxSeries = useFxSeries();

  if (isPending) {
    return <LedgerTableSkeleton />;
  }

  if (isError || data === undefined) {
    return (
      <ScreenErrorCard
        testId="activity-error-card"
        errorTestId="activity-error"
        title={t("title")}
        message={isOnline ? t("error") : t("offline")}
        retryLabel={t("retry")}
        onRetry={refetch}
      />
    );
  }

  const displayedPage = Math.min(page, totalPages);
  const events = data.data;
  const movements = buildLedgerMovements(events, groups, counterparts);
  const selected = events.find((event) => event.id === selectedId) ?? null;

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center gap-3 border-b p-3">
          <LedgerTypeFilter value={type} onChange={setType} />
          <LedgerSourceFilter
            value={sourceId}
            sources={storedSources}
            onChange={setSourceId}
          />
          <LedgerDateFilter
            value={from}
            ariaLabel={t("filter.fromLabel")}
            testId="activity-from-filter"
            onChange={setFrom}
          />
          <LedgerDateFilter
            value={to}
            ariaLabel={t("filter.toLabel")}
            testId="activity-to-filter"
            onChange={setTo}
          />
          <LedgerBasisFilter value={basis} onChange={setBasis} />
        </div>
        {movements.length === 0 ? (
          <p
            data-testid="activity-empty"
            className="p-8 text-center text-sm text-muted-foreground"
          >
            {t("empty")}
          </p>
        ) : (
          <LedgerTable
            movements={movements}
            storedSources={storedSources}
            order={order}
            onToggleOrder={toggleOrder}
            onSelect={setSelectedId}
          />
        )}
        <ActivityPagination
          page={displayedPage}
          totalPages={totalPages}
          onPageChange={handlePageChange}
        />
      </div>

      {deletedEvent !== null ? (
        <div
          data-testid="activity-undo-bar"
          className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3"
        >
          <p className="text-sm text-muted-foreground">
            {t("delete.undoMessage")}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="activity-undo"
            disabled={isUndoPending}
            onClick={handleUndo}
          >
            {t("delete.undo")}
          </Button>
          {undoRefused ? (
            <p
              data-testid="activity-undo-refused"
              className="text-sm text-destructive"
            >
              {t("delete.undoSourceGone")}
            </p>
          ) : null}
        </div>
      ) : null}

      <LedgerEventDetail
        key={selectedId ?? "none"}
        event={selected}
        events={events}
        groups={groups}
        storedSources={storedSources}
        residue={
          selected === null ? null : residueOf(selected, underivedSpends)
        }
        displayCurrency={preferences.currency}
        prices={priceSeries.data}
        fx={fxSeries.data ?? undefined}
        isDeletePending={deleteMutation.isPending}
        isDeleteError={deleteMutation.isError}
        onDelete={handleDelete}
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
};
