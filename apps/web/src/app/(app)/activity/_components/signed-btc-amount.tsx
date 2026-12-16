import { Bitcoin } from "lucide-react";
import { formatBtc } from "@/lib";

type SignedBtcAmountProps = {
  sats: number;
  locale: string;
  incoming: boolean;
};

export const SignedBtcAmount = ({
  sats,
  locale,
  incoming,
}: Readonly<SignedBtcAmountProps>) => (
  <span
    data-testid="signed-btc-amount"
    className="inline-flex items-center gap-0.5"
  >
    <span>{incoming ? "+" : "-"}</span>
    <Bitcoin aria-hidden="true" className="size-[1em] shrink-0" />
    <span className="sr-only">₿</span>
    <span>{formatBtc(Math.abs(sats), locale)}</span>
  </span>
);
