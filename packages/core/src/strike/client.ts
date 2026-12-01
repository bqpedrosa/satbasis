import { balancesPayloadSchema, type StrikeBalanceRow } from "./balances";
import { depositsPayloadSchema, type StrikeDepositItem } from "./deposits";

export const STRIKE_DEPOSIT_PAGE_SIZE = 100;

export type StrikeTransportRequest = {
  method: "GET";
  url: string;
  headers: Readonly<Record<string, string>>;
};

export type StrikeTransportAnswer = {
  status: number;
  body: unknown;
};

export type StrikeTransport = (
  request: StrikeTransportRequest,
) => Promise<StrikeTransportAnswer>;

export type StrikeRead<T> = {
  status: number;
  data: T | null;
};

export type StrikeClient = {
  readBalances: (
    origin: string,
    key: string,
  ) => Promise<StrikeRead<StrikeBalanceRow[]>>;
  readDeposits: (
    origin: string,
    key: string,
  ) => Promise<StrikeRead<StrikeDepositItem[]>>;
};

const depositPagePath = (skip: number): string =>
  `/v1/deposits?$skip=${skip}&$top=${STRIKE_DEPOSIT_PAGE_SIZE}`;

const requestOf = (
  origin: string,
  key: string,
  path: string,
): StrikeTransportRequest => ({
  method: "GET",
  url: `${origin.replace(/\/+$/, "")}${path}`,
  headers: { authorization: `Bearer ${key}` },
});

const pageSignature = (items: readonly StrikeDepositItem[]): string =>
  items.map((item) => item.id).join(",");

export const createStrikeClient = ({
  transport,
}: {
  transport: StrikeTransport;
}): StrikeClient => {
  const readBalances = async (
    origin: string,
    key: string,
  ): Promise<StrikeRead<StrikeBalanceRow[]>> => {
    const answer = await transport(requestOf(origin, key, "/v1/balances"));

    if (answer.status !== 200) {
      return { status: answer.status, data: null };
    }

    const parsed = balancesPayloadSchema.safeParse(answer.body);

    return { status: answer.status, data: parsed.success ? parsed.data : null };
  };

  const readDeposits = async (
    origin: string,
    key: string,
  ): Promise<StrikeRead<StrikeDepositItem[]>> => {
    const items: StrikeDepositItem[] = [];
    let skip = 0;
    let previous: string | null = null;

    for (;;) {
      const answer = await transport(
        requestOf(origin, key, depositPagePath(skip)),
      );

      if (answer.status !== 200) {
        return { status: answer.status, data: null };
      }

      const parsed = depositsPayloadSchema.safeParse(answer.body);

      if (!parsed.success) {
        return { status: answer.status, data: null };
      }

      if (parsed.data.items.length === 0) {
        break;
      }

      const signature = pageSignature(parsed.data.items);

      if (signature === previous) {
        break;
      }

      previous = signature;
      items.push(...parsed.data.items);
      skip += parsed.data.items.length;
    }

    return { status: 200, data: items };
  };

  return { readBalances, readDeposits };
};
