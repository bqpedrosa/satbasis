export type DemoChainUtxo = {
  txid: string;
  vout: number;
  valueSats: number;
  blockHeight: number | null;
  blockTime: number | null;
};

export type DemoChainOutpoint = {
  txid: string;
  vout: number;
};

export type DemoChainVin = {
  spentOutpoint: DemoChainOutpoint | null;
};

export type DemoChainVout = {
  valueSats: number;
  address: string | null;
};

export type DemoChainTransaction = {
  txid: string;
  blockHeight: number | null;
  blockTime: number | null;
  feeSats: number;
  vin: readonly DemoChainVin[];
  vout: readonly DemoChainVout[];
};

export type DemoChainAnswer = {
  address: string;
  history: readonly DemoChainTransaction[];
  utxos: readonly DemoChainUtxo[];
};

export type DemoChainSpend = {
  spentOutpoint: DemoChainOutpoint;
  spendTxid: string;
  destination: DemoChainUtxo;
  blockHeight: number;
  blockTime: number;
  feeSats: number;
};

export const DEMO_CHAIN_FIRST_ADDRESS =
  "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu";

export const DEMO_CHAIN_BOUNDARY_ADDRESS =
  "bc1q27yd7vz8m5kz230wuyncfe3pyazez6ah58yzy0";

export const DEMO_CHAIN_LATE_ADDRESS =
  "bc1q7ynxq7vj5uevr243zalsyguttmn636wh7dkml0";

export const DEMO_CHAIN_LEGACY_FIRST_ADDRESS =
  "1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA";

export const DEMO_CHAIN_NESTED_FIRST_ADDRESS =
  "37VucYSaXLCAsxYyAPfbSi9eh4iEcbShgf";

export const DEMO_CHAIN_TAPROOT_FIRST_ADDRESS =
  "bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr";

export const DEMO_CHAIN_DESTINATION_ADDRESS =
  "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";

const EXTERNAL_TXID =
  "f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0f0";
const FUND_ONE_TXID =
  "a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1";
const FUND_TWO_TXID =
  "a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2";
const SPEND_ONE_TXID =
  "a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3a3";
const SPEND_TWO_TXID =
  "a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4a4";
const CONFIRMED_TXID =
  "d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1d1";
const UNCONFIRMED_TXID =
  "e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2e2";
const SPEND_TXID =
  "d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8d8";
const SPEND_BLOCK_HEIGHT = 800_001;
const SPEND_BLOCK_TIME = 1_700_000_060_000;
const SPEND_FEE_SATS = 1_000;
const FLOOR_TXID =
  "d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9d9";
const FLOOR_INPUT_TXID =
  "f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1f1";
const FLOOR_BLOCK_HEIGHT = 800_020;
const FLOOR_BLOCK_TIME = 1_700_000_120_000;
const FLOOR_FEE_SATS = 1_000;
const LATE_TXID =
  "b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7b7";
const LATE_BLOCK_HEIGHT = 800_100;
const LATE_BLOCK_TIME = 1_700_000_200_000;
const LATE_VALUE_SATS = 25_000;
const LEGACY_TXID =
  "b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1b1";
const NESTED_TXID =
  "b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2";
const TAPROOT_TXID =
  "b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3b3";

const outsideInput: DemoChainVin = {
  spentOutpoint: { txid: EXTERNAL_TXID, vout: 0 },
};

const SPEND_ONE_TRANSACTION: DemoChainTransaction = {
  txid: SPEND_ONE_TXID,
  blockHeight: 700_020,
  blockTime: 1_690_000_200_000,
  feeSats: 1_000,
  vin: [{ spentOutpoint: { txid: FUND_ONE_TXID, vout: 0 } }],
  vout: [{ valueSats: 99_000, address: DEMO_CHAIN_DESTINATION_ADDRESS }],
};

const SPEND_TWO_TRANSACTION: DemoChainTransaction = {
  txid: SPEND_TWO_TXID,
  blockHeight: 700_030,
  blockTime: 1_690_000_300_000,
  feeSats: 500,
  vin: [{ spentOutpoint: { txid: FUND_TWO_TXID, vout: 0 } }],
  vout: [{ valueSats: 19_500, address: DEMO_CHAIN_DESTINATION_ADDRESS }],
};

const FUND_ONE_TRANSACTION: DemoChainTransaction = {
  txid: FUND_ONE_TXID,
  blockHeight: 700_000,
  blockTime: 1_690_000_000_000,
  feeSats: 0,
  vin: [outsideInput],
  vout: [{ valueSats: 100_000, address: DEMO_CHAIN_FIRST_ADDRESS }],
};

const FUND_TWO_TRANSACTION: DemoChainTransaction = {
  txid: FUND_TWO_TXID,
  blockHeight: 700_010,
  blockTime: 1_690_000_100_000,
  feeSats: 0,
  vin: [outsideInput],
  vout: [{ valueSats: 20_000, address: DEMO_CHAIN_FIRST_ADDRESS }],
};

export const DEMO_CHAIN_LATE_IMPORT_HISTORY: readonly DemoChainTransaction[] = [
  SPEND_ONE_TRANSACTION,
  FUND_TWO_TRANSACTION,
  FUND_ONE_TRANSACTION,
];

export const DEMO_CHAIN_ANSWERS: readonly DemoChainAnswer[] = [
  {
    address: DEMO_CHAIN_FIRST_ADDRESS,
    history: [
      SPEND_TWO_TRANSACTION,
      SPEND_ONE_TRANSACTION,
      FUND_TWO_TRANSACTION,
      FUND_ONE_TRANSACTION,
    ],
    utxos: [],
  },
  {
    address: DEMO_CHAIN_LEGACY_FIRST_ADDRESS,
    history: [
      {
        txid: LEGACY_TXID,
        blockHeight: 800_200,
        blockTime: 1_700_000_200_000,
        feeSats: 0,
        vin: [outsideInput],
        vout: [
          {
            valueSats: 50_000,
            address: DEMO_CHAIN_LEGACY_FIRST_ADDRESS,
          },
        ],
      },
    ],
    utxos: [
      {
        txid: LEGACY_TXID,
        vout: 0,
        valueSats: 50_000,
        blockHeight: 800_200,
        blockTime: 1_700_000_200_000,
      },
    ],
  },
  {
    address: DEMO_CHAIN_NESTED_FIRST_ADDRESS,
    history: [
      {
        txid: NESTED_TXID,
        blockHeight: 800_300,
        blockTime: 1_700_000_300_000,
        feeSats: 0,
        vin: [outsideInput],
        vout: [
          {
            valueSats: 40_000,
            address: DEMO_CHAIN_NESTED_FIRST_ADDRESS,
          },
        ],
      },
    ],
    utxos: [
      {
        txid: NESTED_TXID,
        vout: 0,
        valueSats: 40_000,
        blockHeight: 800_300,
        blockTime: 1_700_000_300_000,
      },
    ],
  },
  {
    address: DEMO_CHAIN_TAPROOT_FIRST_ADDRESS,
    history: [
      {
        txid: TAPROOT_TXID,
        blockHeight: 800_400,
        blockTime: 1_700_000_400_000,
        feeSats: 0,
        vin: [outsideInput],
        vout: [
          {
            valueSats: 30_000,
            address: DEMO_CHAIN_TAPROOT_FIRST_ADDRESS,
          },
        ],
      },
    ],
    utxos: [
      {
        txid: TAPROOT_TXID,
        vout: 0,
        valueSats: 30_000,
        blockHeight: 800_400,
        blockTime: 1_700_000_400_000,
      },
    ],
  },
  {
    address: DEMO_CHAIN_BOUNDARY_ADDRESS,
    history: [
      {
        txid: UNCONFIRMED_TXID,
        blockHeight: null,
        blockTime: null,
        feeSats: 0,
        vin: [outsideInput],
        vout: [{ valueSats: 15_000, address: DEMO_CHAIN_BOUNDARY_ADDRESS }],
      },
      {
        txid: CONFIRMED_TXID,
        blockHeight: 800_000,
        blockTime: 1_700_000_000_000,
        feeSats: 0,
        vin: [outsideInput],
        vout: [{ valueSats: 120_000, address: DEMO_CHAIN_BOUNDARY_ADDRESS }],
      },
    ],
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
        vout: 0,
        valueSats: 15_000,
        blockHeight: null,
        blockTime: null,
      },
    ],
  },
];

export const DEMO_CHAIN_SPEND_TXID = SPEND_TXID;

export const DEMO_CHAIN_SPEND: DemoChainSpend = {
  spentOutpoint: { txid: CONFIRMED_TXID, vout: 0 },
  spendTxid: DEMO_CHAIN_SPEND_TXID,
  destination: {
    txid: DEMO_CHAIN_SPEND_TXID,
    vout: 0,
    valueSats: 119_000,
    blockHeight: SPEND_BLOCK_HEIGHT,
    blockTime: SPEND_BLOCK_TIME,
  },
  blockHeight: SPEND_BLOCK_HEIGHT,
  blockTime: SPEND_BLOCK_TIME,
  feeSats: SPEND_FEE_SATS,
};

export const DEMO_CHAIN_SPEND_TRANSACTION: DemoChainTransaction = {
  txid: DEMO_CHAIN_SPEND_TXID,
  blockHeight: SPEND_BLOCK_HEIGHT,
  blockTime: SPEND_BLOCK_TIME,
  feeSats: SPEND_FEE_SATS,
  vin: [{ spentOutpoint: DEMO_CHAIN_SPEND.spentOutpoint }],
  vout: [
    {
      valueSats: DEMO_CHAIN_SPEND.destination.valueSats,
      address: DEMO_CHAIN_BOUNDARY_ADDRESS,
    },
  ],
};

export const DEMO_CHAIN_FLOOR_TXID = FLOOR_TXID;

export const DEMO_CHAIN_FLOOR: DemoChainSpend = {
  spentOutpoint: { txid: CONFIRMED_TXID, vout: 0 },
  spendTxid: DEMO_CHAIN_FLOOR_TXID,
  destination: {
    txid: DEMO_CHAIN_FLOOR_TXID,
    vout: 0,
    valueSats: 121_000,
    blockHeight: FLOOR_BLOCK_HEIGHT,
    blockTime: FLOOR_BLOCK_TIME,
  },
  blockHeight: FLOOR_BLOCK_HEIGHT,
  blockTime: FLOOR_BLOCK_TIME,
  feeSats: FLOOR_FEE_SATS,
};

export const DEMO_CHAIN_FLOOR_TRANSACTION: DemoChainTransaction = {
  txid: DEMO_CHAIN_FLOOR_TXID,
  blockHeight: FLOOR_BLOCK_HEIGHT,
  blockTime: FLOOR_BLOCK_TIME,
  feeSats: FLOOR_FEE_SATS,
  vin: [
    { spentOutpoint: DEMO_CHAIN_FLOOR.spentOutpoint },
    { spentOutpoint: { txid: FLOOR_INPUT_TXID, vout: 0 } },
  ],
  vout: [
    {
      valueSats: DEMO_CHAIN_FLOOR.destination.valueSats,
      address: DEMO_CHAIN_BOUNDARY_ADDRESS,
    },
  ],
};

export const DEMO_CHAIN_LATE_TRANSACTION: DemoChainTransaction = {
  txid: LATE_TXID,
  blockHeight: LATE_BLOCK_HEIGHT,
  blockTime: LATE_BLOCK_TIME,
  feeSats: 0,
  vin: [outsideInput],
  vout: [{ valueSats: LATE_VALUE_SATS, address: DEMO_CHAIN_LATE_ADDRESS }],
};

export const DEMO_CHAIN_LATE_ANSWER: DemoChainAnswer = {
  address: DEMO_CHAIN_LATE_ADDRESS,
  history: [DEMO_CHAIN_LATE_TRANSACTION],
  utxos: [
    {
      txid: LATE_TXID,
      vout: 0,
      valueSats: LATE_VALUE_SATS,
      blockHeight: LATE_BLOCK_HEIGHT,
      blockTime: LATE_BLOCK_TIME,
    },
  ],
};
