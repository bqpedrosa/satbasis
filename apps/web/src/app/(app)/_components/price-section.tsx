"use client";

import type { RangeValue } from "@zk-sats/core";
import type { Currency } from "@/lib";
import { PriceCard } from "./price-card";

type PriceSectionProps = {
  currency: Currency;
  range: RangeValue;
};

export const PriceSection = ({
  currency,
  range,
}: Readonly<PriceSectionProps>) => (
  <PriceCard currency={currency} range={range} />
);
