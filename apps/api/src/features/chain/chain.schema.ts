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

const TXID_PATTERN = /^[0-9a-f]{64}$/i;

export const chainTxidSchema = z.string().regex(TXID_PATTERN);

export const chainOutspendQuerySchema = z.strictObject({
  txid: chainTxidSchema,
  vout: z
    .string()
    .regex(/^\d+$/)
    .transform((value) => Number(value))
    .pipe(z.number().int().nonnegative()),
});

export type ChainOutspendQuery = z.infer<typeof chainOutspendQuerySchema>;

export const chainTransactionQuerySchema = z.strictObject({
  txid: chainTxidSchema,
});

export type ChainTransactionQuery = z.infer<typeof chainTransactionQuerySchema>;

export const chainBlockStatusSchema = z.object({
  block_height: z.number().int().nonnegative().nullable(),
  block_hash: z.string().nullable(),
  block_time: z.number().int().nonnegative().nullable(),
});

export type ChainBlockStatus = z.infer<typeof chainBlockStatusSchema>;

export const chainOutspendResponseSchema = z.discriminatedUnion("spent", [
  z.object({ spent: z.literal(false) }),
  z.object({
    spent: z.literal(true),
    txid: z.string().min(1),
    vin: z.number().int().nonnegative(),
    status: chainBlockStatusSchema,
  }),
]);

export type ChainOutspendResponse = z.infer<typeof chainOutspendResponseSchema>;

export const chainTransactionResponseSchema = z.object({
  txid: z.string().min(1),
  fee: z.number().int().nonnegative(),
  status: chainBlockStatusSchema,
});

export type ChainTransactionResponse = z.infer<
  typeof chainTransactionResponseSchema
>;

export const chainHistoryVinSchema = z.union([
  z.object({
    txid: z.string().min(1),
    vout: z.number().int().nonnegative(),
  }),
  z.object({ txid: z.literal(null), vout: z.literal(null) }),
]);

export type ChainHistoryVin = z.infer<typeof chainHistoryVinSchema>;

export const chainHistoryVoutSchema = z.object({
  n: z.number().int().nonnegative(),
  value: z.number().int().nonnegative(),
  scriptpubkey_address: z.string().min(1).nullable(),
});

export type ChainHistoryVout = z.infer<typeof chainHistoryVoutSchema>;

export const chainHistoryTransactionSchema = z.object({
  txid: z.string().min(1),
  status: chainBlockStatusSchema,
  vin: z.array(chainHistoryVinSchema),
  vout: z.array(chainHistoryVoutSchema),
});

export type ChainHistoryTransaction = z.infer<
  typeof chainHistoryTransactionSchema
>;

export const chainHistoryResponseSchema = z.array(
  chainHistoryTransactionSchema,
);

export type ChainHistoryResponse = z.infer<typeof chainHistoryResponseSchema>;

export const chainHistoryQuerySchema = z.strictObject({
  address: chainAddressSchema,
  afterTxid: chainTxidSchema.optional(),
});

export type ChainHistoryQuery = z.infer<typeof chainHistoryQuerySchema>;

export const chainTipResponseSchema = z.object({
  height: z.number().int().nonnegative(),
});

export type ChainTipResponse = z.infer<typeof chainTipResponseSchema>;
