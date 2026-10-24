import { z } from "zod";
import { requestUpstreamJson } from "../../lib";
import type { ChainConfig } from "./chain.config";
import type {
  ChainPort,
  ChainQueryFailure,
  ChainQueryResult,
} from "./chain.port";
import type {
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

const esploraTransactionsSchema = z.array(
  z.object({ txid: z.string().min(1) }),
);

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

const RATE_LIMITED_STATUS = 429;

const classifyRefusal =
  (retryAfterMs: number) =>
  (status: number): ChainQueryFailure => {
    if (status === RATE_LIMITED_STATUS) {
      return { reason: "rate-limited", retryAfterMs };
    }

    return status >= 500
      ? { reason: "upstream-error", status }
      : { reason: "refused", status };
  };

const requestJson = async <T>(
  schema: z.ZodType<T>,
  url: string,
  timeoutMs: number,
  classify: (status: number) => ChainQueryFailure,
): Promise<ChainQueryResult<T>> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const result = await requestUpstreamJson(schema, url, controller.signal);

    if (result.ok) {
      return { ok: true, data: result.data };
    }

    if (result.failure.reason === "invalid-payload") {
      return { ok: false, failure: { reason: "invalid-payload" } };
    }

    return { ok: false, failure: classify(result.failure.status) };
  } catch {
    return {
      ok: false,
      failure: controller.signal.aborted
        ? { reason: "timeout" }
        : { reason: "invalid-payload" },
    };
  } finally {
    clearTimeout(timer);
  }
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
    fetchTransactionCount: async (address) => {
      const result = await requestJson(
        esploraTransactionsSchema,
        addressUrl(address, "txs"),
        config.timeoutMs,
        classify,
      );

      return result.ok ? { ok: true, data: result.data.length } : result;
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
