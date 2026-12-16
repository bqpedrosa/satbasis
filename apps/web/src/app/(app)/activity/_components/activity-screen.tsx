"use client";

import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Pagination } from "@/components/pagination";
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
import { cn } from "@/lib";
import { buildLedgerMovements, residueOf } from "../_lib/activity";
import { useActivityFilters } from "../_lib/use-activity-filters";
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
  const [filtersOpen, setFiltersOpen] = useState(false);
  const clampedRef = useRef<string | null>(null);
  const storedSources = useSources().data ?? null;
  const sourceId =
    rawSourceId === null ||
    storedSources === null ||
    storedSources.some((source) => source.id === rawSourceId)
      ? rawSourceId
      : null;
  const activeFilterCount = [type, sourceId, from, to, basis].filter(
    (value) => value !== null,
  ).length;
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
  const handleToggleFilters = () => setFiltersOpen((open) => !open);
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
      <div
        data-testid="activity-ledger-card"
        className="@container/ledger overflow-clip rounded-xl border bg-card"
      >
        <div className="border-b">
          <button
            type="button"
            data-testid="activity-filter-toggle"
            aria-expanded={filtersOpen}
            aria-controls="activity-filters-panel"
            aria-label={
              activeFilterCount > 0
                ? `${t("filter.toggle")}, ${t("filter.activeCount", { count: activeFilterCount })}`
                : t("filter.toggle")
            }
            className="flex min-h-11 w-full items-center justify-between gap-2 p-3 text-left text-sm font-medium sm:hidden"
            onClick={handleToggleFilters}
          >
            <span className="flex items-center gap-2">
              {t("filter.toggle")}
              {activeFilterCount > 0 ? (
                <span
                  data-testid="activity-filter-toggle-count"
                  className="inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-secondary px-1.5 text-xs"
                >
                  {activeFilterCount}
                </span>
              ) : null}
            </span>
            <ChevronDown
              aria-hidden="true"
              className={cn(
                "size-4 shrink-0 transition-transform",
                filtersOpen && "rotate-180",
              )}
            />
          </button>
          <div
            id="activity-filters-panel"
            data-testid="activity-filters-panel"
            className={cn(
              "gap-3 p-3 sm:flex sm:flex-wrap sm:items-center",
              filtersOpen
                ? "max-sm:flex max-sm:flex-col max-sm:items-stretch max-sm:[&>[data-testid]]:h-11! max-sm:[&>[data-testid]]:w-full"
                : "hidden sm:flex",
            )}
          >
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
        <Pagination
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
