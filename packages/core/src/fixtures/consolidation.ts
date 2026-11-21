const HEADER =
  "Transaction ID,Time (UTC),Status,Transaction Type,Amount EUR,Fee EUR,Amount BTC,Fee BTC,Description,Exchange Rate,Transaction Hash";

const purchase = (
  id: string,
  time: string,
  amountBtc: string,
  amountEur: string,
): string =>
  `${id},${time},Completed,Purchase,-${amountEur},,${amountBtc},,,50000.00,`;

const send = (
  id: string,
  time: string,
  amountBtc: string,
  hash: string,
): string => `${id},${time},Completed,Send,,,-${amountBtc},,,,${hash}`;

export const CONSOLIDATION_STATEMENT_ONE = [
  HEADER,
  purchase(
    "c1111111-1111-4111-8111-111111111111",
    "Jan 02 2024 09:15:20",
    "0.00200000",
    "100.00",
  ),
  purchase(
    "c2222222-2222-4222-8222-222222222222",
    "Jan 03 2024 09:15:20",
    "0.00200000",
    "100.00",
  ),
  purchase(
    "c3333333-3333-4333-8333-333333333333",
    "Jan 04 2024 09:15:20",
    "0.00200000",
    "100.00",
  ),
  send(
    "c4444444-4444-4444-8444-444444444444",
    "Feb 01 2024 12:00:00",
    "0.00100000",
    "a".repeat(64),
  ),
  send(
    "c5555555-5555-4555-8555-555555555555",
    "Feb 02 2024 12:00:00",
    "0.00100000",
    "b".repeat(64),
  ),
  send(
    "c6666666-6666-4666-8666-666666666666",
    "Feb 03 2024 12:00:00",
    "0.00100000",
    "c".repeat(64),
  ),
].join("\n");

export const CONSOLIDATION_STATEMENT_TWO = [
  HEADER,
  send(
    "c7777777-7777-4777-8777-777777777777",
    "Feb 04 2024 12:00:00",
    "0.00100000",
    "d".repeat(64),
  ),
  send(
    "c8888888-8888-4888-8888-888888888888",
    "Feb 05 2024 12:00:00",
    "0.00100000",
    "e".repeat(64),
  ),
  send(
    "c9999999-9999-4999-8999-999999999999",
    "Feb 06 2024 12:00:00",
    "0.00100000",
    "f".repeat(64),
  ),
].join("\n");

const CONSOLIDATION_TXID_ONE =
  "c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1c1";
const CONSOLIDATION_TXID_TWO =
  "c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2c2";
const CONSOLIDATION_BLOCK_HEIGHT = 810_000;
const CONSOLIDATION_BLOCK_TIME = 1_707_523_200_000;

export const DEMO_CONSOLIDATION_OUTPUTS = [
  {
    txid: CONSOLIDATION_TXID_ONE,
    vout: 0,
    valueSats: 300_000,
    blockHeight: CONSOLIDATION_BLOCK_HEIGHT,
    blockTime: CONSOLIDATION_BLOCK_TIME,
  },
  {
    txid: CONSOLIDATION_TXID_TWO,
    vout: 1,
    valueSats: 300_000,
    blockHeight: CONSOLIDATION_BLOCK_HEIGHT + 1,
    blockTime: CONSOLIDATION_BLOCK_TIME + 600_000,
  },
] as const;
