import { fxSeriesSchema, SUPPORTED_CURRENCIES } from "@satbasis/core";
import { z } from "zod";

export const fxQuerySchema = z
  .object({
    baseCurrency: z.enum(SUPPORTED_CURRENCIES),
    quoteCurrency: z.enum(SUPPORTED_CURRENCIES),
    startDate: z.iso.date().optional(),
    endDate: z.iso.date().optional(),
  })
  .refine((query) => query.baseCurrency !== query.quoteCurrency, {
    message: "baseCurrency and quoteCurrency must differ",
    path: ["quoteCurrency"],
  })
  .refine(
    (query) =>
      query.startDate === undefined ||
      query.endDate === undefined ||
      query.startDate <= query.endDate,
    {
      message: "startDate must be on or before endDate",
      path: ["endDate"],
    },
  );

export type FxQuery = z.infer<typeof fxQuerySchema>;

const fxSeriesResponseSchema = fxSeriesSchema;

export type FxSeriesResponse = z.infer<typeof fxSeriesResponseSchema>;
