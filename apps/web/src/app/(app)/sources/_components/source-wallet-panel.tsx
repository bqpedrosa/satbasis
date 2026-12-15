"use client";

import type { Source } from "@zk-sats/core";
import { useLocale, useTranslations } from "next-intl";
import { useWalletSummaries, useWalletUnlinkedOutputs } from "@/hooks";
import { formatSats, type WalletChainSummary } from "@/lib";
import { ageParts } from "../_lib/sources";

const CHAINS = ["external", "internal"] as const;

type ChainName = (typeof CHAINS)[number];

type SourceWalletPanelProps = {
  source: Source;
};

export const SourceWalletPanel = ({
  source,
}: Readonly<SourceWalletPanelProps>) => {
  const t = useTranslations("Sources");
  const locale = useLocale();
  const summaries = useWalletSummaries([source.id]);
  const unlinked = useWalletUnlinkedOutputs();
  const summary = summaries.data?.[source.id];

  const describeCoverage = (
    chain: ChainName,
    chainSummary: WalletChainSummary,
  ): string => {
    const depth =
      chainSummary.walkedTo === null ? 0 : chainSummary.walkedTo + 1;
    const base = t("wallet.coverage.chain", {
      chain: t(`wallet.chains.${chain}`),
      depth,
      boundary: t(`wallet.coverage.${chainSummary.boundaryState}`),
    });
    const age =
      chainSummary.coveredAt === null
        ? null
        : ageParts(chainSummary.coveredAt, Date.now());

    return age === null
      ? base
      : `${base} · ${t("wallet.coverage.asOf", {
          age: t(`wallet.row.age.${age.unit}`, { count: age.count }),
        })}`;
  };

  const neverScanned =
    summary !== undefined &&
    CHAINS.every((chain) => {
      const chainSummary = summary.chains[chain];

      return (
        chainSummary.addresses === 0 &&
        chainSummary.walkedTo === null &&
        chainSummary.coveredAt === null
      );
    });
  const lowerBound =
    summary !== undefined &&
    ((source.status === "active" && source.lastError !== null) ||
      CHAINS.some(
        (chain) => summary.chains[chain].boundaryState === "inconclusive",
      ));
  const undecidedEntry = unlinked.data?.find(
    (entry) => entry.sourceId === source.id,
  );

  return (
    <div data-testid="source-wallet-panel" className="flex flex-col gap-4">
      <p className="text-xs text-muted-foreground">{t("walletPanel.title")}</p>
      {lowerBound ? (
        <p data-testid="wallet-panel-lower-bound" className="text-sm">
          {t("wallet.scanStopped")}
        </p>
      ) : null}
      {summary === undefined ? null : neverScanned ? (
        <p data-testid="wallet-panel-not-scanned" className="text-sm">
          {t("walletPanel.notScanned")}
        </p>
      ) : (
        <>
          {CHAINS.map((chain) => {
            const chainSummary = summary.chains[chain];
            const depth =
              chainSummary.walkedTo === null ? 0 : chainSummary.walkedTo + 1;

            return (
              <div
                key={chain}
                data-testid={`wallet-chain-${chain}`}
                className="flex flex-col gap-1"
              >
                <p className="text-sm font-medium">
                  {t(`wallet.chains.${chain}`)}
                </p>
                <p
                  data-testid={`wallet-chain-${chain}-found`}
                  className="text-sm"
                >
                  {t("wallet.row.found", {
                    addresses: depth,
                    outputs: chainSummary.outputs,
                    sats: formatSats(chainSummary.sats, locale),
                  })}
                </p>
                <p
                  data-testid={`wallet-chain-${chain}-coverage`}
                  className="text-xs text-muted-foreground"
                >
                  {describeCoverage(chain, chainSummary)}
                </p>
              </div>
            );
          })}
          {summary.outputs === 0 ? (
            <p data-testid="wallet-panel-no-outputs" className="text-sm">
              {t("walletPanel.noOutputs")}
            </p>
          ) : null}
        </>
      )}
      {summary === undefined ||
      undecidedEntry === undefined ||
      undecidedEntry.count === 0 ? null : (
        <p data-testid="wallet-panel-undecided" className="text-sm">
          {t("wallet.row.undecided", {
            count: undecidedEntry.count,
            sats: formatSats(undecidedEntry.sats, locale),
          })}
        </p>
      )}
    </div>
  );
};
