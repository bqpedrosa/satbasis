"use client";

import type { Source } from "@zk-sats/core";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button, Card, CardContent } from "@/components/ui";
import {
  useRemoveSource,
  useSources,
  useWalletScan,
  useWalletSummaries,
  useWalletUnlinkedOutputs,
} from "@/hooks";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { isSourceRemovalError } from "@/lib/sources-store";
import { AddSourceDialog } from "./add-source-dialog";
import { RemoveSourceDialog } from "./remove-source-dialog";
import { SourceList } from "./source-list";
import { SourceListSkeleton } from "./source-list-skeleton";
import { SourceReconciliationDialog } from "./source-reconciliation-dialog";
import { SourceStatementsDialog } from "./source-statements-dialog";

export const SourcesScreen = () => {
  const t = useTranslations("Sources");
  const isOnline = useOnlineStatus();
  const { data, isPending, isError, refetch } = useSources();
  const walletIds = (data ?? [])
    .filter((source) => source.kind === "wallet")
    .map((source) => source.id);
  const summaries = useWalletSummaries(walletIds);
  const unlinkedOutputs = useWalletUnlinkedOutputs();
  const undecided = Object.fromEntries(
    (unlinkedOutputs.data ?? []).map((entry) => [
      entry.sourceId,
      { count: entry.count, sats: entry.sats },
    ]),
  );
  const walletScan = useWalletScan();
  const removeSource = useRemoveSource();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<Source | null>(null);
  const [statementsSource, setStatementsSource] = useState<Source | null>(null);
  const [reconcileSource, setReconcileSource] = useState<Source | null>(null);

  const handleScan = (source: Source, extend: boolean): void => {
    walletScan.scan({ sourceId: source.id, extend });
  };

  if (isPending) {
    return <SourceListSkeleton />;
  }

  if (isError || data === undefined) {
    return (
      <Card data-testid="sources-error-card">
        <CardContent className="flex flex-col items-start gap-3">
          <p data-testid="sources-error" className="text-sm text-destructive">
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-end">
        <Button
          type="button"
          size="sm"
          data-testid="sources-add"
          onClick={() => setIsAddOpen(true)}
        >
          <Plus className="size-4" aria-hidden="true" />
          {t("add")}
        </Button>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        {data.length === 0 ? (
          <p
            data-testid="sources-empty"
            className="p-8 text-center text-sm text-muted-foreground"
          >
            {t("empty")}
          </p>
        ) : (
          <SourceList
            sources={data}
            summaries={summaries.data ?? {}}
            undecided={undecided}
            scanProgress={walletScan.progress}
            scanResult={walletScan.result}
            isScanning={walletScan.isScanning}
            onScan={handleScan}
            onStatements={setStatementsSource}
            onReconcile={setReconcileSource}
            onRemove={(source) => {
              removeSource.reset();
              setPendingRemoval(source);
            }}
          />
        )}
      </div>

      <AddSourceDialog open={isAddOpen} onOpenChange={setIsAddOpen} />
      {statementsSource === null ? null : (
        <SourceStatementsDialog
          source={statementsSource}
          onOpenChange={(open) => {
            if (!open) {
              setStatementsSource(null);
            }
          }}
        />
      )}
      {reconcileSource === null ? null : (
        <SourceReconciliationDialog
          source={reconcileSource}
          onOpenChange={(open) => {
            if (!open) {
              setReconcileSource(null);
            }
          }}
        />
      )}
      {pendingRemoval === null ? null : (
        <RemoveSourceDialog
          source={pendingRemoval}
          isPending={removeSource.isPending}
          isError={removeSource.isError}
          forgottenSteps={
            isSourceRemovalError(removeSource.error)
              ? removeSource.error.removed
              : undefined
          }
          onOpenChange={(open) => {
            if (!open) {
              setPendingRemoval(null);
            }
          }}
          onConfirm={() => {
            removeSource.mutate(
              { id: pendingRemoval.id },
              {
                onSuccess: () => setPendingRemoval(null),
              },
            );
          }}
        />
      )}
    </div>
  );
};
