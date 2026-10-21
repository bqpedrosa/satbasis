import { z } from "zod";

const BASE58_ADDRESS_PATTERN = /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/;
const BECH32_ADDRESS_PATTERN =
  /^(bc1|tb1)[023456789acdefghjklmnpqrstuvwxyz]{11,87}$/i;

export const chainAddressSchema = z.union([
  z.string().regex(BASE58_ADDRESS_PATTERN),
  z.string().regex(BECH32_ADDRESS_PATTERN),
]);

export type ChainAddress = z.infer<typeof chainAddressSchema>;

export const chainQuerySchema = z.strictObject({
  address: chainAddressSchema,
});

export type ChainQuery = z.infer<typeof chainQuerySchema>;

export const chainTipQuerySchema = z.strictObject({});

export type ChainTipQuery = z.infer<typeof chainTipQuerySchema>;

export const chainUtxoStatusSchema = z.object({
  block_height: z.number().int().nonnegative().nullable(),
  block_hash: z.string().nullable(),
  block_time: z.number().int().nonnegative().nullable(),
});

export type ChainUtxoStatus = z.infer<typeof chainUtxoStatusSchema>;

export const chainUtxoResponseSchema = z.object({
  txid: z.string().min(1),
  vout: z.number().int().nonnegative(),
  value: z.number().int().nonnegative(),
  status: chainUtxoStatusSchema,
});

export type ChainUtxoResponse = z.infer<typeof chainUtxoResponseSchema>;

export const chainUtxosResponseSchema = z.array(chainUtxoResponseSchema);

export type ChainUtxosResponse = z.infer<typeof chainUtxosResponseSchema>;

export const chainHistoryResponseSchema = z.object({
  transactionCount: z.number().int().nonnegative(),
});

export type ChainHistoryResponse = z.infer<typeof chainHistoryResponseSchema>;

export const chainTipResponseSchema = z.object({
  height: z.number().int().nonnegative(),
});

export type ChainTipResponse = z.infer<typeof chainTipResponseSchema>;
