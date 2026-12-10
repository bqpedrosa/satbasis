"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import {
  useDeleteLedgerEvent,
  useLedgerGroups,
  useSources,
  useUnderivedSpends,
} from "@/hooks";
import { useLedgerEvents } from "@/hooks/use-ledger-events";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { buildLedgerMovements, residueOf } from "../_lib/activity";
import { useActivityFilters } from "../_lib/use-activity-filters";
import { LedgerEventDetail } from "./ledger-event-detail";
import { LedgerTable } from "./ledger-table";
import { LedgerTableSkeleton } from "./ledger-table-skeleton";
import { LedgerTypeFilter } from "./ledger-type-filter";

export const ActivityScreen = () => {
  const t = useTranslations("Activity");
  const isOnline = useOnlineStatus();
  const { type, order, setType, toggleOrder } = useActivityFilters();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const {
    data,
    isPending,
    isError,
    refetch,
    pageNumber,
    hasNextPage,
    hasPreviousPage,
    goToNextPage,
    goToPreviousPage,
  } = useLedgerEvents({ type, order });
  const { groups } = useLedgerGroups();
  const underivedSpends = useUnderivedSpends();
  const {
    deletedEvent,
    undoRefused,
    handleDelete,
    handleUndo,
    isUndoPending,
    deleteMutation,
  } = useDeleteLedgerEvent();
  const storedSources = useSources().data ?? null;

  if (isPending) {
    return <LedgerTableSkeleton />;
  }

  if (isError || data === undefined) {
    return (
      <Card data-testid="activity-error-card">
        <CardHeader>
          <CardTitle>{t("title")}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-3">
          <p data-testid="activity-error" className="text-sm text-destructive">
            {isOnline ? t("error") : t("offline")}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void refetch()}
          >
            {t("retry")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const events = data.data;
  const movements = buildLedgerMovements(events, groups);
  const selected = events.find((event) => event.id === selectedId) ?? null;

  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center justify-between gap-4 border-b p-3">
          <LedgerTypeFilter value={type} onChange={setType} />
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
        <div className="flex items-center justify-between gap-2 border-t p-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="activity-previous-page"
            disabled={!hasPreviousPage}
            onClick={goToPreviousPage}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            {t("pagination.previous")}
          </Button>
          <span
            data-testid="activity-page"
            className="text-sm text-muted-foreground"
          >
            {t("pagination.page", { page: pageNumber + 1 })}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="activity-next-page"
            disabled={!hasNextPage}
            onClick={goToNextPage}
          >
            {t("pagination.next")}
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>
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
        isDeletePending={deleteMutation.isPending}
        isDeleteError={deleteMutation.isError}
        onDelete={handleDelete}
        onClose={() => setSelectedId(null)}
      />
    </div>
  );
};
