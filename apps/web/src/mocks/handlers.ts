import type { HealthResponse } from "@satbasis/api";
import { SUPPORTED_CURRENCIES } from "@satbasis/core";
import {
  DEMO_CHAIN_ANSWERS,
  DEMO_CHAIN_BOUNDARY_ADDRESS,
  DEMO_CHAIN_FIRST_ADDRESS,
  DEMO_CHAIN_FLOOR,
  DEMO_CHAIN_FLOOR_TRANSACTION,
  DEMO_CHAIN_LATE_ANSWER,
  DEMO_CHAIN_LATE_IMPORT_HISTORY,
  DEMO_CHAIN_LATE_TRANSACTION,
  DEMO_CHAIN_SPEND,
  DEMO_CHAIN_SPEND_TRANSACTION,
  DEMO_CONSOLIDATION_OUTPUTS,
  type DemoChainSpend,
  type DemoChainTransaction,
  type DemoChainUtxo,
} from "@satbasis/core/fixtures";
import { HttpResponse, http } from "msw/http";
import { type Currency, DEFAULT_CURRENCY } from "@/lib";
import {
  MOCK_FX_SERIES,
  makePriceSeries,
  STRIKE_BTC_BALANCE_ROW,
  STRIKE_COMPLETED_DEPOSIT,
  STRIKE_OVERFLOW_DEPOSITS,
  STRIKE_STACK_BALANCE_ROW,
  STRIKE_UNUSABLE_BALANCE_ROW,
  STRIKE_USD_BALANCE_ROW,
} from "./fixtures";

export const MOCK_HEALTH: HealthResponse = {
  status: "ok",
  service: "satbasis-api",
  timestamp: "2024-01-01T00:00:00.000Z",
  version: "0.1.0",
};

const PRICE_ERROR_SCENARIO = "priceError";
const WALLET_SPEND_SCENARIO = "walletSpend";
const WALLET_FLOOR_SCENARIO = "walletFloor";
const WALLET_HISTORY_SCENARIO = "walletHistory";
const WALLET_REFUSAL_SCENARIO = "walletRefusal";
const WALLET_LATE_RECEIVE_SCENARIO = "walletLateReceive";
const CONSOLIDATION_SCENARIO = "consolidation";
const MOCK_HISTORY_PAGE_SIZE = 2;
const STRIKE_SCENARIO = "strike";
const STRIKE_DEPOSITS_EMPTY = {
  items: [],
  count: 0,
  isCountUnknown: false,
};

const getScenarioParams = (): URLSearchParams => {
  if (typeof window === "undefined") {
    return new URLSearchParams();
  }

  return new URLSearchParams(window.location.search);
};

const strikeScenario = (): string | null =>
  getScenarioParams().get(STRIKE_SCENARIO);

const isStrikeRefusal = (): boolean =>
  ["refused", "rateLimited", "unreachable"].includes(strikeScenario() ?? "");

const strikeRefusal = () => {
  const scenario = strikeScenario();

  if (scenario === "unreachable") {
    return HttpResponse.error();
  }

  const status = scenario === "rateLimited" ? 429 : 401;

  return HttpResponse.json(
    {
      data: {
        status,
        code: status === 429 ? "TOO_MANY_REQUESTS" : "UNAUTHORIZED",
        message: "The host answered with a refusal.",
      },
    },
    { status },
  );
};

const strikeBalances = () => {
  switch (strikeScenario()) {
    case "unusable":
      return [STRIKE_UNUSABLE_BALANCE_ROW, STRIKE_USD_BALANCE_ROW];
    case "stack":
    case "depositOverflow":
      return [STRIKE_STACK_BALANCE_ROW, STRIKE_USD_BALANCE_ROW];
    case "noBtcRow":
      return [STRIKE_USD_BALANCE_ROW];
    default:
      return [STRIKE_BTC_BALANCE_ROW, STRIKE_USD_BALANCE_ROW];
  }
};

const isPriceErrorScenario = (): boolean =>
  getScenarioParams().get(PRICE_ERROR_SCENARIO) === "1";

const isWalletSpendScenario = (): boolean =>
  ["1", "2"].includes(getScenarioParams().get(WALLET_SPEND_SCENARIO) ?? "");

const isWalletSpendRecordedScenario = (): boolean =>
  getScenarioParams().get(WALLET_SPEND_SCENARIO) === "2";

const isWalletFloorScenario = (): boolean =>
  getScenarioParams().get(WALLET_FLOOR_SCENARIO) === "1";

const isConsolidationScenario = (): boolean =>
  getScenarioParams().get(CONSOLIDATION_SCENARIO) === "1";

const isWalletHistoryScenario = (): boolean =>
  getScenarioParams().get(WALLET_HISTORY_SCENARIO) === "1";

const isWalletRefusalScenario = (): boolean =>
  getScenarioParams().get(WALLET_REFUSAL_SCENARIO) === "1";

const isWalletLateReceiveScenario = (): boolean =>
  getScenarioParams().get(WALLET_LATE_RECEIVE_SCENARIO) === "1";

const chainRefusal = (code: string, message: string) =>
  HttpResponse.json(
    { success: false, error: { code, message } },
    { status: 502 },
  );

const priceErrorResponse = () =>
  HttpResponse.json(
    {
      success: false,
      error: { code: "PRICE_PROVIDER_ERROR", message: "Price request failed" },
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

const getFxCurrency = (
  request: Request,
  name: string,
  fallback: Currency,
): Currency => {
  const value = new URL(request.url).searchParams.get(name);

  return (
    SUPPORTED_CURRENCIES.find((currency) => currency === value) ?? fallback
  );
};

const fxSeriesFor = (request: Request) => {
  const params = new URL(request.url).searchParams;
  const baseCurrency = getFxCurrency(request, "baseCurrency", "EUR");
  const quoteCurrency = getFxCurrency(request, "quoteCurrency", "USD");
  const startMs = Date.parse(params.get("startDate") ?? "");
  const endMs = Date.parse(params.get("endDate") ?? "");
  const inverted = baseCurrency === "USD" && quoteCurrency === "EUR";

  return {
    baseCurrency,
    quoteCurrency,
    points: MOCK_FX_SERIES.points
      .filter(
        (point) =>
          (!Number.isFinite(startMs) || point.timestamp >= startMs) &&
          (!Number.isFinite(endMs) || point.timestamp <= endMs),
      )
      .map((point) =>
        inverted ? { timestamp: point.timestamp, rate: 1 / point.rate } : point,
      ),
  };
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

  if (
    isWalletLateReceiveScenario() &&
    address === DEMO_CHAIN_LATE_ANSWER.address
  ) {
    return DEMO_CHAIN_LATE_ANSWER;
  }

  return DEMO_CHAIN_ANSWERS.find((answer) => answer.address === address);
};

const consolidationHistory = (): DemoChainTransaction[] =>
  [...DEMO_CONSOLIDATION_OUTPUTS].reverse().map((output) => ({
    txid: output.txid,
    blockHeight: output.blockHeight,
    blockTime: output.blockTime,
    feeSats: 0,
    vin: [
      {
        spentOutpoint: { txid: `${output.txid.slice(0, 61)}000`, vout: 0 },
      },
    ],
    vout: Array.from({ length: output.vout + 1 }, (_, n) =>
      n === output.vout
        ? { valueSats: output.valueSats, address: DEMO_CHAIN_BOUNDARY_ADDRESS }
        : { valueSats: 0, address: null },
    ),
  }));

const historyFor = (request: Request): readonly DemoChainTransaction[] => {
  const answer = chainAnswerFor(request);

  if (isWalletHistoryScenario()) {
    return answer?.address === DEMO_CHAIN_FIRST_ADDRESS
      ? DEMO_CHAIN_LATE_IMPORT_HISTORY
      : [];
  }

  if (isConsolidationScenario()) {
    return answer?.address === DEMO_CHAIN_BOUNDARY_ADDRESS
      ? consolidationHistory()
      : [];
  }

  if (isWalletFloorScenario()) {
    return answer?.address === DEMO_CHAIN_BOUNDARY_ADDRESS
      ? [DEMO_CHAIN_FLOOR_TRANSACTION, ...(answer.history ?? [])]
      : [];
  }

  if (isWalletSpendScenario()) {
    if (answer?.address !== DEMO_CHAIN_BOUNDARY_ADDRESS) {
      return [];
    }

    return [
      ...(isWalletSpendRecordedScenario()
        ? [DEMO_CHAIN_SPEND_TRANSACTION]
        : []),
      ...(answer.history ?? []),
    ];
  }

  return answer?.history ?? [];
};

const toHistoryTransaction = (transaction: DemoChainTransaction) => ({
  txid: transaction.txid,
  status: {
    block_height: transaction.blockHeight,
    block_hash: transaction.blockHeight === null ? null : "demo-block-hash",
    block_time:
      transaction.blockTime === null
        ? null
        : transaction.blockTime / MS_PER_SECOND,
  },
  vin: transaction.vin.map(({ spentOutpoint }) =>
    spentOutpoint === null
      ? { txid: null, vout: null }
      : { txid: spentOutpoint.txid, vout: spentOutpoint.vout },
  ),
  vout: transaction.vout.map((output, n) => ({
    n,
    value: output.valueSats,
    scriptpubkey_address: output.address,
  })),
});

const DEMO_CHAIN_TRANSACTIONS = [
  ...DEMO_CHAIN_ANSWERS.flatMap((answer) => answer.history),
  DEMO_CHAIN_SPEND_TRANSACTION,
  DEMO_CHAIN_FLOOR_TRANSACTION,
  DEMO_CHAIN_LATE_TRANSACTION,
];

const feesByTxid = new Map(
  DEMO_CHAIN_TRANSACTIONS.map(
    (transaction) => [transaction.txid, transaction.feeSats] as const,
  ),
);

const lastConfirmedTxid = (
  transactions: readonly DemoChainTransaction[],
): string | null => {
  for (let index = transactions.length - 1; index >= 0; index -= 1) {
    const transaction = transactions[index];

    if (transaction !== undefined && transaction.blockHeight !== null) {
      return transaction.txid;
    }
  }

  return null;
};

const unspentAfter = (
  utxos: readonly DemoChainUtxo[],
  spend: DemoChainSpend,
): DemoChainUtxo[] =>
  utxos.filter(
    (utxo) =>
      !(
        utxo.txid === spend.spentOutpoint.txid &&
        utxo.vout === spend.spentOutpoint.vout
      ),
  );

const spendRecordedAt = (
  txid: string | null,
  vout: number,
): DemoChainSpend | null => {
  const records = [
    { enabled: isWalletSpendRecordedScenario(), spend: DEMO_CHAIN_SPEND },
    { enabled: isWalletFloorScenario(), spend: DEMO_CHAIN_FLOOR },
  ];

  return (
    records.find(
      ({ enabled, spend }) =>
        enabled &&
        txid === spend.spentOutpoint.txid &&
        vout === spend.spentOutpoint.vout,
    )?.spend ?? null
  );
};

const utxosFor = (request: Request): DemoChainUtxo[] => {
  const answer = chainAnswerFor(request);
  const utxos = answer?.utxos ?? [];

  if (isWalletHistoryScenario()) {
    return [];
  }

  if (isConsolidationScenario()) {
    return answer?.address === DEMO_CHAIN_BOUNDARY_ADDRESS
      ? [...DEMO_CONSOLIDATION_OUTPUTS]
      : [...utxos];
  }

  if (isWalletFloorScenario()) {
    return answer?.address === DEMO_CHAIN_BOUNDARY_ADDRESS
      ? [...unspentAfter(utxos, DEMO_CHAIN_FLOOR), DEMO_CHAIN_FLOOR.destination]
      : unspentAfter(utxos, DEMO_CHAIN_FLOOR);
  }

  if (!isWalletSpendRecordedScenario()) {
    return [...utxos];
  }

  return answer?.address === DEMO_CHAIN_BOUNDARY_ADDRESS
    ? [...unspentAfter(utxos, DEMO_CHAIN_SPEND), DEMO_CHAIN_SPEND.destination]
    : unspentAfter(utxos, DEMO_CHAIN_SPEND);
};

export const HANDLERS = [
  http.get("https://api.strike.me/v1/balances", () => {
    if (isStrikeRefusal()) {
      return strikeRefusal();
    }

    if (strikeScenario() === "unreadable") {
      return HttpResponse.json({ rows: strikeBalances() });
    }

    return HttpResponse.json(strikeBalances());
  }),
  http.get("https://api.strike.me/v1/deposits", ({ request }) => {
    if (isStrikeRefusal()) {
      return strikeRefusal();
    }

    const skip = Number(new URL(request.url).searchParams.get("$skip") ?? "0");
    const withDeposit = strikeScenario() === "deposit" && skip === 0;
    const withOverflowDeposits =
      strikeScenario() === "depositOverflow" && skip === 0;

    if (withOverflowDeposits) {
      return HttpResponse.json({
        items: STRIKE_OVERFLOW_DEPOSITS,
        count: STRIKE_OVERFLOW_DEPOSITS.length,
        isCountUnknown: false,
      });
    }

    return HttpResponse.json(
      withDeposit
        ? {
            items: [STRIKE_COMPLETED_DEPOSIT],
            count: 1,
            isCountUnknown: false,
          }
        : STRIKE_DEPOSITS_EMPTY,
    );
  }),
  http.get("*/api/v1/health", () => {
    return HttpResponse.json({
      success: true,
      data: MOCK_HEALTH,
    });
  }),
  http.get("*/api/v1/fx/series", ({ request }) => {
    return HttpResponse.json({
      success: true,
      data: fxSeriesFor(request),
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
  http.get("*/api/v1/chain/history", ({ request }) => {
    const address = new URL(request.url).searchParams.get("address");

    if (isWalletRefusalScenario() && address === DEMO_CHAIN_BOUNDARY_ADDRESS) {
      return chainRefusal(
        "CHAIN_HISTORY_LIMIT_EXCEEDED",
        "One address has too much history for the chain service to answer",
      );
    }

    const cursor = new URL(request.url).searchParams.get("cursor");
    const transactions = [...historyFor(request)];
    const position =
      cursor === null
        ? -1
        : transactions.findIndex((transaction) => transaction.txid === cursor);
    const rest = transactions.slice(position + 1);
    const page = rest.slice(0, MOCK_HISTORY_PAGE_SIZE);
    const lastConfirmed = lastConfirmedTxid(page);
    const hasNextPage = rest.length > page.length && lastConfirmed !== null;

    return HttpResponse.json({
      success: true,
      data: {
        data: page.map(toHistoryTransaction),
        pagination: {
          nextCursor: hasNextPage ? lastConfirmed : null,
          prevCursor: cursor,
          hasNextPage,
        },
      },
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
    const spend = spendRecordedAt(txid, vout);

    return HttpResponse.json({
      success: true,
      data:
        spend === null
          ? { spent: false }
          : {
              spent: true,
              txid: spend.spendTxid,
              vin: 0,
              status: {
                block_height: spend.blockHeight,
                block_hash: "demo-block-hash",
                block_time: spend.blockTime / MS_PER_SECOND,
              },
            },
    });
  }),
  http.get("*/api/v1/chain/transaction", ({ request }) => {
    const txid = new URL(request.url).searchParams.get("txid") ?? "";
    const fee = feesByTxid.get(txid);
    const transaction = DEMO_CHAIN_TRANSACTIONS.find(
      (candidate) => candidate.txid === txid,
    );

    if (fee === undefined || transaction === undefined) {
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
        txid,
        fee,
        status:
          transaction.blockHeight === null || transaction.blockTime === null
            ? { block_height: null, block_hash: null, block_time: null }
            : {
                block_height: transaction.blockHeight,
                block_hash: "demo-block-hash",
                block_time: transaction.blockTime / MS_PER_SECOND,
              },
      },
    });
  }),
];
