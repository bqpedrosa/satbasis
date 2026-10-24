export type DemoSpentOutpoint = {
  txid: string;
  vout: number;
  valueSats: number;
};

export type DemoSpendOutput = {
  address: string;
  valueSats: number;
  walletOwned: boolean;
};

export type DemoWalletSpend = {
  spendTxid: string;
  spentOutpoints: readonly DemoSpentOutpoint[];
  feeSats: number;
  blockHeight: number;
  blockTime: number;
  outputs: readonly DemoSpendOutput[];
};

const TXID_A =
  "d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3";
const TXID_B =
  "d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4";
const SPEND_A =
  "d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5d5";
const SPEND_B =
  "d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6d6";
const SPEND_C =
  "d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7d7";
const DESTINATION = "bc1qdemodestination0000000000000000000000000";
const WALLET_ADDRESS = "bc1qdemoself000000000000000000000000000000";

export const DEMO_WALLET_SPEND_TWO_OUTPUTS: DemoWalletSpend = {
  spendTxid: SPEND_A,
  spentOutpoints: [
    { txid: TXID_A, vout: 0, valueSats: 70_000 },
    { txid: TXID_B, vout: 1, valueSats: 80_000 },
  ],
  feeSats: 1_500,
  blockHeight: 800_100,
  blockTime: 1_700_100_000_000,
  outputs: [{ address: DESTINATION, valueSats: 148_500, walletOwned: false }],
};

export const DEMO_WALLET_SPEND_SELF: DemoWalletSpend = {
  spendTxid: SPEND_B,
  spentOutpoints: [{ txid: TXID_A, vout: 2, valueSats: 120_000 }],
  feeSats: 500,
  blockHeight: 800_110,
  blockTime: 1_700_200_000_000,
  outputs: [{ address: WALLET_ADDRESS, valueSats: 119_500, walletOwned: true }],
};

export const DEMO_WALLET_SPEND_CHANGE: DemoWalletSpend = {
  spendTxid: SPEND_C,
  spentOutpoints: [{ txid: TXID_B, vout: 2, valueSats: 120_000 }],
  feeSats: 1_000,
  blockHeight: 800_120,
  blockTime: 1_700_300_000_000,
  outputs: [
    { address: DESTINATION, valueSats: 50_000, walletOwned: false },
    { address: WALLET_ADDRESS, valueSats: 69_000, walletOwned: true },
  ],
};

export const DEMO_WALLET_SPENDS: readonly DemoWalletSpend[] = [
  DEMO_WALLET_SPEND_TWO_OUTPUTS,
  DEMO_WALLET_SPEND_SELF,
  DEMO_WALLET_SPEND_CHANGE,
];
