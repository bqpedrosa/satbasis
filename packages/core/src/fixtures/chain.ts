export type DemoChainUtxo = {
  txid: string;
  vout: number;
  valueSats: number;
  blockHeight: number | null;
  blockTime: number | null;
};

export type DemoChainAnswer = {
  address: string;
  transactionCount: number;
  utxos: readonly DemoChainUtxo[];
};

export const DEMO_CHAIN_FIRST_ADDRESS =
  "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu";

export const DEMO_CHAIN_BOUNDARY_ADDRESS =
  "bc1q27yd7vz8m5kz230wuyncfe3pyazez6ah58yzy0";

const CONFIRMED_TXID =
  "d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1";
const UNCONFIRMED_TXID =
  "e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2";

export const DEMO_CHAIN_ANSWERS: readonly DemoChainAnswer[] = [
  {
    address: DEMO_CHAIN_FIRST_ADDRESS,
    transactionCount: 4,
    utxos: [],
  },
  {
    address: DEMO_CHAIN_BOUNDARY_ADDRESS,
    transactionCount: 2,
    utxos: [
      {
        txid: CONFIRMED_TXID,
        vout: 0,
        valueSats: 120_000,
        blockHeight: 800_000,
        blockTime: 1_700_000_000_000,
      },
      {
        txid: UNCONFIRMED_TXID,
        vout: 1,
        valueSats: 15_000,
        blockHeight: null,
        blockTime: null,
      },
    ],
  },
];
