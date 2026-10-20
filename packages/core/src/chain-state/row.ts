import { z } from "zod";
import { utxoSchema } from "../contract";

export const chainStateUtxoSchema = utxoSchema.extend({
  walletId: z.string().min(1),
  blockTime: z.number().int().nonnegative().nullable(),
});

export type ChainStateUtxo = z.infer<typeof chainStateUtxoSchema>;
