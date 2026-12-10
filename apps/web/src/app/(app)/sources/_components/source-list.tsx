"use client";

import {
  type Source,
  scanFailureCodeSchema,
  type WalletScan,
} from "@zk-sats/core";
import { Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Fragment } from "react";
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { WalletChainSummary, WalletSummary } from "@/lib";
import { formatDate, formatSats } from "@/lib";
import type {
  ExtensionAnswer,
  WalletScanRunResult,
} from "@/lib/wallet-scan-run";
import { ageParts, getScanProgress, STATUS_VARIANTS } from "../_lib/sources";

const SYNCED_FORMAT: Intl.DateTimeFormatOptions = {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};

const CHAINS = ["external", "internal"] as const;

type SourceListProps = {
  sources: Source[];
  summaries: Record<string, WalletSummary>;
  undecided: Readonly<Record<string, { count: number; sats: number }>>;
  scanProgress: (sourceId: string) => WalletScan | null;
  scanResult: (sourceId: string) => WalletScanRunResult | null;
  isScanning: (sourceId: string) => boolean;
  onScan: (source: Source, extend: boolean) => void;
  onStatements: (source: Source) => void;
  onReconcile: (source: Source) => void;
  onRemove: (source: Source) => void;
};

export const SourceList = ({
  sources,
  summaries,
  undecided,
  scanProgress,
  scanResult,
  isScanning,
  onScan,
  onStatements,
  onReconcile,
  onRemove,
}: Readonly<SourceListProps>) => {
  const t = useTranslations("Sources");
  const locale = useLocale();
  const describeError = (code: string): string => {
    const failure = scanFailureCodeSchema.safeParse(code);

    return failure.success ? t(`wallet.failure.${failure.data}`) : code;
  };

  const describeAge = (at: number): string => {
    const { unit, count } = ageParts(at, Date.now());

    return t(`wallet.row.age.${unit}`, { count });
  };

  const describeCoverage = (
    chain: (typeof CHAINS)[number],
    summary: WalletChainSummary,
  ): string => {
    const base = t("wallet.coverage.chain", {
      chain: t(`wallet.chains.${chain}`),
      depth: summary.walkedTo === null ? 0 : summary.walkedTo + 1,
      boundary: t(`wallet.coverage.${summary.boundaryState}`),
    });

    return summary.coveredAt === null
      ? base
      : `${base} · ${t("wallet.coverage.asOf", {
          age: describeAge(summary.coveredAt),
        })}`;
  };

  const describeExtensionChain = (
    chain: (typeof CHAINS)[number],
    answer: ExtensionAnswer,
  ): string[] => {
    const entry = answer.chains[chain];
    const statements: string[] = [
      t("wallet.extension.walkedTo", {
        chain: t(`wallet.chains.${chain}`),
        depth: entry.walkedTo,
      }),
    ];

    if (entry.observedBeyond) {
      statements.push(
        t("wallet.extension.observedBeyond", {
          chain: t(`wallet.chains.${chain}`),
        }),
      );
    } else if (entry.boundaryState !== null) {
      statements.push(
        t(`wallet.extension.${entry.boundaryState}`, {
          chain: t(`wallet.chains.${chain}`),
        }),
      );
    }

    if (entry.previousHighestIndex !== null) {
      statements.push(
        t(
          entry.usedBeyondPrevious
            ? "wallet.extension.beyondPreviousUsed"
            : "wallet.extension.beyondPreviousUnused",
          { chain: t(`wallet.chains.${chain}`) },
        ),
      );
    }

    return statements;
  };

  return (
    <Table data-testid="sources-table">
      <TableHeader>
        <TableRow>
          <TableHead>{t("columns.label")}</TableHead>
          <TableHead>{t("columns.kind")}</TableHead>
          <TableHead>{t("columns.status")}</TableHead>
          <TableHead>{t("columns.found")}</TableHead>
          <TableHead>{t("columns.lastSynced")}</TableHead>
          <TableHead className="text-right">{t("columns.actions")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sources.map((source) => {
          const isWallet = source.kind === "wallet";
          const summary = isWallet ? summaries[source.id] : undefined;
          const undecidedEntry = isWallet ? undecided[source.id] : undefined;
          const inFlight = isWallet && isScanning(source.id);
          const syncing = inFlight || source.status === "syncing";
          const progress = isWallet && syncing ? scanProgress(source.id) : null;
          const progressView =
            progress === null ? null : getScanProgress(progress);
          const result = isWallet ? scanResult(source.id) : null;
          const answer = result?.ok === true ? result.extension : null;
          const refusal =
            result?.ok === false && result.reason !== "scan" ? result : null;

          return (
            <Fragment key={source.id}>
              <TableRow data-testid="source-row">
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
                      {isWallet && source.status === "active"
                        ? t("wallet.lastErrorPartial", {
                            message: describeError(source.lastError),
                          })
                        : t("lastError", {
                            message: describeError(source.lastError),
                          })}
                    </p>
                  )}
                </TableCell>
                <TableCell className="max-w-72">
                  {isWallet ? (
                    <span className="flex min-w-0 flex-col">
                      <span data-testid="wallet-found">
                        {syncing ? (
                          <>
                            {t("wallet.row.syncing")}
                            {progressView === null
                              ? null
                              : ` · ${t("wallet.progress", {
                                  scanned: progressView.scanned,
                                  total: progressView.total,
                                })}`}
                          </>
                        ) : summary === undefined ? null : (
                          t("wallet.row.found", {
                            addresses: summary.addresses,
                            outputs: summary.outputs,
                            sats: formatSats(summary.sats, locale),
                          })
                        )}
                      </span>
                      {summary === undefined ||
                      summary.addresses === 0 ? null : (
                        <Tooltip>
                          <TooltipTrigger
                            type="button"
                            data-testid="wallet-coverage"
                            className="block max-w-72 min-w-0 truncate bg-transparent p-0 text-left text-xs text-muted-foreground"
                          >
                            {CHAINS.map((chain, position) => (
                              <span
                                key={chain}
                                data-testid={`wallet-coverage-${chain}`}
                              >
                                {position > 0 ? " · " : null}
                                {describeCoverage(chain, summary.chains[chain])}
                              </span>
                            ))}
                          </TooltipTrigger>
                          <TooltipContent>
                            {CHAINS.map((chain) =>
                              describeCoverage(chain, summary.chains[chain]),
                            ).join(" · ")}
                          </TooltipContent>
                        </Tooltip>
                      )}
                      {undecidedEntry === undefined ||
                      undecidedEntry.count === 0 ? null : (
                        <span
                          data-testid="wallet-unlinked"
                          className="text-xs text-muted-foreground"
                        >
                          {t("wallet.row.undecided", {
                            count: undecidedEntry.count,
                            sats: formatSats(undecidedEntry.sats, locale),
                          })}
                        </span>
                      )}
                    </span>
                  ) : (
                    t("wallet.row.none")
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {source.lastSyncedAt === null
                    ? t("neverSynced")
                    : isWallet
                      ? describeAge(source.lastSyncedAt)
                      : formatDate(source.lastSyncedAt, locale, SYNCED_FORMAT)}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    {isWallet ? (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-testid="wallet-scan-now"
                          aria-label={t("wallet.row.syncNowLabel", {
                            label: source.label,
                          })}
                          disabled={inFlight}
                          onClick={() => onScan(source, false)}
                        >
                          {t("wallet.row.syncNow")}
                        </Button>
                        {summary?.offersExtension === true ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            data-testid="wallet-scan-extend"
                            aria-label={t("wallet.row.extendLabel", {
                              label: source.label,
                            })}
                            disabled={inFlight}
                            onClick={() => onScan(source, true)}
                          >
                            {t("wallet.row.extend")}
                          </Button>
                        ) : null}
                      </>
                    ) : null}
                    {source.kind === "strike" ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid="source-reconcile"
                        aria-label={t("reconcile.openLabel", {
                          label: source.label,
                        })}
                        onClick={() => onReconcile(source)}
                      >
                        {t("reconcile.open")}
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid="source-statements"
                      aria-label={t("statements.openLabel", {
                        label: source.label,
                      })}
                      onClick={() => onStatements(source)}
                    >
                      {t("statements.open")}
                    </Button>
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
                  </div>
                </TableCell>
              </TableRow>
              {answer === null ? null : (
                <TableRow data-testid="wallet-extension-answer">
                  <TableCell colSpan={6}>
                    <div className="flex flex-col gap-1 text-sm">
                      <p className="font-medium">
                        {t("wallet.extension.title")}
                      </p>
                      {CHAINS.map((chain) => (
                        <p
                          key={chain}
                          data-testid={`wallet-extension-${chain}`}
                          className="text-muted-foreground"
                        >
                          {describeExtensionChain(chain, answer).join(" ")}
                        </p>
                      ))}
                      <p
                        data-testid="wallet-extension-counts"
                        className="text-muted-foreground"
                      >
                        {t("wallet.extension.counts", {
                          addresses: answer.addresses,
                          outputs: answer.outputs,
                          receipts: answer.receipts,
                        })}
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              )}
              {refusal === null ? null : (
                <TableRow data-testid="wallet-scan-refusal">
                  <TableCell colSpan={6}>
                    <p className="text-sm text-destructive">
                      {refusal.reason === "receipts"
                        ? t("wallet.receiptsError")
                        : t("wallet.row.unavailable")}
                    </p>
                  </TableCell>
                </TableRow>
              )}
            </Fragment>
          );
        })}
      </TableBody>
    </Table>
  );
};
