import { type Currency, valuationCurrency } from "@zk-sats/core";
import { listEvents } from "./db";
import { getPreferences } from "./preferences-store";

export const readValuationCurrency = async (): Promise<Currency> =>
  valuationCurrency(await listEvents(), getPreferences().currency).currency;
