import { z } from "zod";
import { utxoSchema } from "../contract";

export const chainStateUtxoSchema = utxoSchema.extend({
  walletId: z.string().min(1),
  blockTime: z.number().int().nonnegative().nullable(),
  spentByTxid: z.string().min(1).nullable(),
  spentBlockHeight: z.number().int().nonnegative().nullable(),
  spentBlockTime: z.number().int().nonnegative().nullable(),
  spentFeeSats: z.number().int().nonnegative().nullable(),
});

export type ChainStateUtxo = z.infer<typeof chainStateUtxoSchema>;
