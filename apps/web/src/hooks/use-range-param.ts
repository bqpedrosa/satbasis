"use client";

import {
  DEFAULT_RANGE,
  parseRange,
  RANGE_PARAM,
  type RangeValue,
} from "@satbasis/core";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export const useRangeParam = (): [RangeValue, (range: RangeValue) => void] => {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const range = parseRange(searchParams.get(RANGE_PARAM));

  const setRange = (next: RangeValue) => {
    const params = new URLSearchParams(searchParams.toString());

    if (next === DEFAULT_RANGE) {
      params.delete(RANGE_PARAM);
    } else {
      params.set(RANGE_PARAM, next);
    }

    const query = params.toString();

    router.replace(query ? `${pathname}?${query}` : pathname, {
      scroll: false,
    });
  };

  return [range, setRange];
};
