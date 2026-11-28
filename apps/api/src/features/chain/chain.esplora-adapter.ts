import { z } from "zod";
import { requestUpstreamJson } from "../../lib";
import type { ChainConfig } from "./chain.config";
import type {
  ChainPort,
  ChainQueryFailure,
  ChainQueryResult,
} from "./chain.port";
import type {
  ChainHistoryTransaction,
  ChainHistoryVin,
  ChainOutspendResponse,
  ChainTransactionResponse,
  ChainUtxoResponse,
  ChainUtxoStatus,
} from "./chain.schema";

const esploraUtxoStatusSchema = z.object({
  confirmed: z.boolean(),
  block_height: z.number().int().nonnegative().nullish(),
  block_hash: z.string().nullish(),
  block_time: z.number().int().nonnegative().nullish(),
});

const esploraUtxoSchema = z.object({
  txid: z.string().min(1),
  vout: z.number().int().nonnegative(),
  value: z.number().int().nonnegative(),
  status: esploraUtxoStatusSchema,
});

const esploraUtxosSchema = z.array(esploraUtxoSchema);

const esploraHistoryVinSchema = z.object({
  txid: z.string().nullish(),
  vout: z.number().int().nonnegative().nullish(),
  is_coinbase: z.boolean().nullish(),
});

const esploraHistoryVoutSchema = z.object({
  scriptpubkey_address: z.string().nullish(),
  value: z.number().int().nonnegative(),
});

const esploraHistoryTransactionSchema = z.object({
  txid: z.string().min(1),
  status: esploraUtxoStatusSchema,
  vin: z.array(esploraHistoryVinSchema),
  vout: z.array(esploraHistoryVoutSchema),
});

const esploraHistorySchema = z.array(esploraHistoryTransactionSchema);

const esploraTipHeightSchema = z.number().int().nonnegative();

const esploraOutspendSchema = z.object({
  spent: z.boolean(),
  txid: z.string().min(1).nullish(),
  vin: z.number().int().nonnegative().nullish(),
  status: esploraUtxoStatusSchema.nullish(),
});

const esploraTransactionSchema = z.object({
  txid: z.string().min(1),
  fee: z.number().int().nonnegative(),
  status: esploraUtxoStatusSchema,
});

const normaliseStatus = (
  status: z.infer<typeof esploraUtxoStatusSchema>,
): ChainUtxoStatus | null => {
  if (!status.confirmed) {
    return { block_height: null, block_hash: null, block_time: null };
  }

  if (
    status.block_height == null ||
    status.block_hash == null ||
    status.block_time == null
  ) {
    return null;
  }

  return {
    block_height: status.block_height,
    block_hash: status.block_hash,
    block_time: status.block_time,
  };
};

const toOutspend = (
  data: z.infer<typeof esploraOutspendSchema>,
): ChainOutspendResponse | null => {
  if (!data.spent) {
    return { spent: false };
  }

  if (data.txid == null || data.vin == null || data.status == null) {
    return null;
  }

  const status = normaliseStatus(data.status);

  return status === null
    ? null
    : { spent: true, txid: data.txid, vin: data.vin, status };
};

const toTransaction = (
  data: z.infer<typeof esploraTransactionSchema>,
): ChainTransactionResponse | null => {
  const status = normaliseStatus(data.status);

  return status === null ? null : { txid: data.txid, fee: data.fee, status };
};

const toHistoryVin = (
  vin: z.infer<typeof esploraHistoryVinSchema>,
): ChainHistoryVin | null => {
  if (vin.is_coinbase === true) {
    return { txid: null, vout: null };
  }

  return vin.txid == null || vin.vout == null
    ? null
    : { txid: vin.txid, vout: vin.vout };
};

const toHistoryTransaction = (
  data: z.infer<typeof esploraHistoryTransactionSchema>,
): ChainHistoryTransaction | null => {
  const status = normaliseStatus(data.status);

  if (status === null) {
    return null;
  }

  const vin: ChainHistoryVin[] = [];

  for (const input of data.vin) {
    const outpoint = toHistoryVin(input);

    if (outpoint === null) {
      return null;
    }

    vin.push(outpoint);
  }

  return {
    txid: data.txid,
    status,
    vin,
    vout: data.vout.map((output, n) => ({
      n,
      value: output.value,
      scriptpubkey_address: output.scriptpubkey_address ?? null,
    })),
  };
};

const RATE_LIMITED_STATUS = 429;
const HISTORY_RETRY_ATTEMPTS = 3;
const HISTORY_BACKOFF_MULTIPLIER = 2;
const HISTORY_JITTER_MS = 250;
const HISTORY_MAX_WAIT_MS = 30_000;

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const classifyRefusal =
  (fallbackMs: number) =>
  (status: number, retryAfterMs: number | null): ChainQueryFailure => {
    if (status === RATE_LIMITED_STATUS) {
      return {
        reason: "rate-limited",
        retryAfterMs: retryAfterMs ?? fallbackMs,
      };
    }

    return status >= 500
      ? { reason: "upstream-error", status }
      : { reason: "refused", status };
  };

type Pacing = {
  attempts: number;
  baseMs: number;
};

type Attempt<T> =
  | { kind: "answer"; data: T }
  | { kind: "failure"; failure: ChainQueryFailure }
  | { kind: "refusal"; status: number; retryAfterMs: number | null };

const attemptJson = async <T>(
  schema: z.ZodType<T>,
  url: string,
  timeoutMs: number,
): Promise<Attempt<T>> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const result = await requestUpstreamJson(schema, url, controller.signal);

    if (result.ok) {
      return { kind: "answer", data: result.data };
    }

    if (result.failure.reason === "invalid-payload") {
      return { kind: "failure", failure: { reason: "invalid-payload" } };
    }

    if (result.failure.reason === "unreachable") {
      return { kind: "failure", failure: { reason: "unreachable" } };
    }

    return {
      kind: "refusal",
      status: result.failure.status,
      retryAfterMs: result.failure.retryAfterMs,
    };
  } catch {
    return {
      kind: "failure",
      failure: controller.signal.aborted
        ? { reason: "timeout" }
        : { reason: "invalid-payload" },
    };
  } finally {
    clearTimeout(timer);
  }
};

const backoffMs = (baseMs: number, attempt: number): number =>
  baseMs * HISTORY_BACKOFF_MULTIPLIER ** (attempt - 1);

const jitterMs = (): number =>
  Math.floor(Math.random() * (HISTORY_JITTER_MS + 1));

const requestJson = async <T>(
  schema: z.ZodType<T>,
  url: string,
  timeoutMs: number,
  classify: (status: number, retryAfterMs: number | null) => ChainQueryFailure,
  pacing?: Pacing,
): Promise<ChainQueryResult<T>> => {
  const attempts = pacing === undefined ? 1 : pacing.attempts;

  for (let attempt = 1; ; attempt += 1) {
    const outcome = await attemptJson(schema, url, timeoutMs);

    if (outcome.kind === "answer") {
      return { ok: true, data: outcome.data };
    }

    if (outcome.kind === "failure") {
      return { ok: false, failure: outcome.failure };
    }

    const failure = classify(outcome.status, outcome.retryAfterMs);

    if (pacing === undefined || outcome.status !== RATE_LIMITED_STATUS) {
      return { ok: false, failure };
    }

    if (attempt >= attempts) {
      return { ok: false, failure: { reason: "rate-limited" } };
    }

    const waitMs = outcome.retryAfterMs ?? backoffMs(pacing.baseMs, attempt);

    if (waitMs > HISTORY_MAX_WAIT_MS) {
      return {
        ok: false,
        failure: { reason: "rate-limited", retryAfterMs: waitMs },
      };
    }

    await sleep(waitMs + jitterMs());
  }
};

const lastConfirmedTxid = (
  transactions: readonly ChainHistoryTransaction[],
): string | null => {
  for (let index = transactions.length - 1; index >= 0; index -= 1) {
    const transaction = transactions[index];

    if (transaction !== undefined && transaction.status.block_height !== null) {
      return transaction.txid;
    }
  }

  return null;
};

export const createEsploraChainPort = (config: ChainConfig): ChainPort => {
  const baseUrl = config.upstreamBaseUrl.replace(/\/+$/, "");
  const classify = classifyRefusal(config.upstreamRetryAfterMs);
  const addressUrl = (address: string, resource: string): string =>
    `${baseUrl}/api/address/${encodeURIComponent(address)}/${resource}`;

  return {
    fetchUtxos: async (address) => {
      const result = await requestJson(
        esploraUtxosSchema,
        addressUrl(address, "utxo"),
        config.timeoutMs,
        classify,
      );

      if (!result.ok) {
        return result;
      }

      const utxos: ChainUtxoResponse[] = [];

      for (const utxo of result.data) {
        const status = normaliseStatus(utxo.status);

        if (status === null) {
          return { ok: false, failure: { reason: "invalid-payload" } };
        }

        utxos.push({
          txid: utxo.txid,
          vout: utxo.vout,
          value: utxo.value,
          status,
        });
      }

      return { ok: true, data: utxos };
    },
    fetchHistory: async (address, cursor) => {
      const data: ChainHistoryTransaction[] = [];
      let requestCursor = cursor;
      let nextCursor: string | null = null;

      for (let page = 0; page < config.historyPageBound; page += 1) {
        const result = await requestJson(
          esploraHistorySchema,
          requestCursor === undefined
            ? addressUrl(address, "txs")
            : `${addressUrl(address, "txs")}/chain/${encodeURIComponent(requestCursor)}`,
          config.timeoutMs,
          classify,
          {
            attempts: HISTORY_RETRY_ATTEMPTS,
            baseMs: config.upstreamRetryAfterMs,
          },
        );

        if (!result.ok) {
          return result;
        }

        if (result.data.length === 0) {
          break;
        }

        const transactions: ChainHistoryTransaction[] = [];

        for (const transaction of result.data) {
          const mapped = toHistoryTransaction(transaction);

          if (mapped === null) {
            return { ok: false, failure: { reason: "invalid-payload" } };
          }

          transactions.push(mapped);
        }

        const last = transactions[transactions.length - 1];

        if (requestCursor !== undefined && last?.txid === requestCursor) {
          return { ok: false, failure: { reason: "invalid-payload" } };
        }

        data.push(...transactions);

        const continuation = lastConfirmedTxid(transactions);

        if (continuation === null) {
          break;
        }

        if (page + 1 === config.historyPageBound) {
          nextCursor = continuation;
          break;
        }

        requestCursor = continuation;
      }

      return {
        ok: true,
        data: {
          data,
          pagination: {
            nextCursor,
            prevCursor: cursor ?? null,
            hasNextPage: nextCursor !== null,
          },
        },
      };
    },
    fetchTipHeight: async () => {
      const result = await requestJson(
        esploraTipHeightSchema,
        `${baseUrl}/api/blocks/tip/height`,
        config.timeoutMs,
        classify,
      );

      return result.ok ? { ok: true, data: result.data } : result;
    },
    fetchOutspend: async (txid, vout) => {
      const result = await requestJson(
        esploraOutspendSchema,
        `${baseUrl}/api/tx/${encodeURIComponent(txid)}/outspend/${vout}`,
        config.timeoutMs,
        classify,
      );

      if (!result.ok) {
        return result;
      }

      const outspend = toOutspend(result.data);

      return outspend === null
        ? { ok: false, failure: { reason: "invalid-payload" } }
        : { ok: true, data: outspend };
    },
    fetchTransaction: async (txid) => {
      const result = await requestJson(
        esploraTransactionSchema,
        `${baseUrl}/api/tx/${encodeURIComponent(txid)}`,
        config.timeoutMs,
        classify,
      );

      if (!result.ok) {
        return result;
      }

      const transaction = toTransaction(result.data);

      return transaction === null
        ? { ok: false, failure: { reason: "invalid-payload" } }
        : { ok: true, data: transaction };
    },
  };
};
