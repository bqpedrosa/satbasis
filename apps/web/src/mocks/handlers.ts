import type { HealthResponse } from "@zk-sats/api";
import { SUPPORTED_CURRENCIES } from "@zk-sats/core";
import {
  DEMO_CHAIN_ANSWERS,
  DEMO_CHAIN_BOUNDARY_ADDRESS,
  DEMO_CHAIN_SPEND,
  DEMO_CONSOLIDATION_OUTPUTS,
  type DemoChainUtxo,
} from "@zk-sats/core/fixtures";
import { HttpResponse, http } from "msw";
import { type Currency, DEFAULT_CURRENCY } from "@/lib";
import { makePortfolioSnapshot, makePriceSeries } from "./fixtures";

export const MOCK_HEALTH: HealthResponse = {
  status: "ok",
  service: "zk-sats-api",
  timestamp: "2024-01-01T00:00:00.000Z",
  version: "0.1.0",
};

const PRICE_ERROR_SCENARIO = "priceError";
const PORTFOLIO_ERROR_SCENARIO = "portfolioError";
const EMPTY_SCENARIO = "empty";
const WALLET_SPEND_SCENARIO = "walletSpend";
const CONSOLIDATION_SCENARIO = "consolidation";

const getScenarioParams = (): URLSearchParams => {
  if (typeof window === "undefined") {
    return new URLSearchParams();
  }

  return new URLSearchParams(window.location.search);
};

const isPriceErrorScenario = (): boolean =>
  getScenarioParams().get(PRICE_ERROR_SCENARIO) === "1";

const isPortfolioErrorScenario = (): boolean =>
  getScenarioParams().get(PORTFOLIO_ERROR_SCENARIO) === "1";

const isEmptyScenario = (): boolean =>
  getScenarioParams().get(EMPTY_SCENARIO) === "1";

const isWalletSpendScenario = (): boolean =>
  getScenarioParams().get(WALLET_SPEND_SCENARIO) === "1";

const isConsolidationScenario = (): boolean =>
  getScenarioParams().get(CONSOLIDATION_SCENARIO) === "1";

const priceErrorResponse = () =>
  HttpResponse.json(
    {
      success: false,
      error: { code: "PRICE_PROVIDER_ERROR", message: "Price request failed" },
    },
    { status: 502 },
  );

const portfolioErrorResponse = () =>
  HttpResponse.json(
    {
      success: false,
      error: {
        code: "PORTFOLIO_UNAVAILABLE",
        message: "Portfolio request failed",
      },
    },
    { status: 502 },
  );

const getCurrency = (request: Request): Currency => {
  const value = new URL(request.url).searchParams.get("currency");

  return (
    SUPPORTED_CURRENCIES.find((currency) => currency === value) ??
    DEFAULT_CURRENCY
  );
};

const MS_PER_SECOND = 1000;

const toUtxoResponse = (utxo: DemoChainUtxo) => ({
  txid: utxo.txid,
  vout: utxo.vout,
  value: utxo.valueSats,
  status: {
    block_height: utxo.blockHeight,
    block_hash: utxo.blockHeight === null ? null : "demo-block-hash",
    block_time: utxo.blockTime === null ? null : utxo.blockTime / MS_PER_SECOND,
  },
});

const chainAnswerFor = (request: Request) => {
  const address = new URL(request.url).searchParams.get("address");

  return DEMO_CHAIN_ANSWERS.find((answer) => answer.address === address);
};

const utxosFor = (request: Request): DemoChainUtxo[] => {
  const answer = chainAnswerFor(request);
  const utxos = answer?.utxos ?? [];

  if (isConsolidationScenario()) {
    return answer?.address === DEMO_CHAIN_BOUNDARY_ADDRESS
      ? [...DEMO_CONSOLIDATION_OUTPUTS]
      : [...utxos];
  }

  if (!isWalletSpendScenario()) {
    return [...utxos];
  }

  const unspent = utxos.filter(
    (utxo) =>
      !(
        utxo.txid === DEMO_CHAIN_SPEND.spentOutpoint.txid &&
        utxo.vout === DEMO_CHAIN_SPEND.spentOutpoint.vout
      ),
  );

  return answer?.address === DEMO_CHAIN_BOUNDARY_ADDRESS
    ? [...unspent, DEMO_CHAIN_SPEND.destination]
    : unspent;
};

export const HANDLERS = [
  http.get("*/api/v1/health", () => {
    return HttpResponse.json({
      success: true,
      data: MOCK_HEALTH,
    });
  }),
  http.get("*/api/v1/price/series", ({ request }) => {
    if (isPriceErrorScenario()) {
      return priceErrorResponse();
    }

    return HttpResponse.json({
      success: true,
      data: makePriceSeries({ currency: getCurrency(request) }),
    });
  }),
  http.get("*/api/v1/portfolio", ({ request }) => {
    if (isPortfolioErrorScenario()) {
      return portfolioErrorResponse();
    }

    if (isEmptyScenario()) {
      return HttpResponse.json({
        success: true,
        data: makePortfolioSnapshot({
          currency: getCurrency(request),
          sats: 0,
          costBasisMinor: 0,
          points: [],
          breakdown: [],
          warnings: [],
        }),
      });
    }

    return HttpResponse.json({
      success: true,
      data: makePortfolioSnapshot({ currency: getCurrency(request) }),
    });
  }),
  http.get("*/api/v1/chain/history", ({ request }) => {
    const answer = chainAnswerFor(request);

    return HttpResponse.json({
      success: true,
      data: { transactionCount: answer?.transactionCount ?? 0 },
    });
  }),
  http.get("*/api/v1/chain/utxos", ({ request }) => {
    return HttpResponse.json({
      success: true,
      data: utxosFor(request).map(toUtxoResponse),
    });
  }),
  http.get("*/api/v1/chain/outspend", ({ request }) => {
    const params = new URL(request.url).searchParams;
    const txid = params.get("txid");
    const vout = Number(params.get("vout"));
    const spent =
      isWalletSpendScenario() &&
      txid === DEMO_CHAIN_SPEND.spentOutpoint.txid &&
      vout === DEMO_CHAIN_SPEND.spentOutpoint.vout;

    return HttpResponse.json({
      success: true,
      data: spent
        ? {
            spent: true,
            txid: DEMO_CHAIN_SPEND.spendTxid,
            vin: 0,
            status: {
              block_height: DEMO_CHAIN_SPEND.blockHeight,
              block_hash: "demo-block-hash",
              block_time: DEMO_CHAIN_SPEND.blockTime / MS_PER_SECOND,
            },
          }
        : { spent: false },
    });
  }),
  http.get("*/api/v1/chain/transaction", ({ request }) => {
    if (!isWalletSpendScenario()) {
      return HttpResponse.json(
        {
          success: false,
          error: {
            code: "CHAIN_TRANSACTION_NOT_FOUND",
            message: "The chain service does not know a transaction",
          },
        },
        { status: 502 },
      );
    }

    return HttpResponse.json({
      success: true,
      data: {
        txid: DEMO_CHAIN_SPEND.spendTxid,
        fee: DEMO_CHAIN_SPEND.feeSats,
        status: {
          block_height: DEMO_CHAIN_SPEND.blockHeight,
          block_hash: "demo-block-hash",
          block_time: DEMO_CHAIN_SPEND.blockTime / MS_PER_SECOND,
        },
      },
    });
  }),
];
