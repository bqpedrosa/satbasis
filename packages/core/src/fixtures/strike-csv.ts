const HEADER =
  "Transaction ID,Time (UTC),Status,Transaction Type,Amount EUR,Fee EUR,Amount BTC,Fee BTC,Description,Exchange Rate,Transaction Hash";

const SEND_TXID = "ab".repeat(32);
const RECEIVE_TXID = "cd".repeat(32);

export const STRIKE_CSV_STATEMENT = [
  HEADER,
  "11111111-1111-4111-8111-111111111111,Sep 01 2026 09:15:20,Completed,Purchase,-42.50,,0.00063331,,,67107.74,",
  "22222222-2222-4222-8222-222222222222,Sep 02 2026 09:15:21,Completed,Purchase,-42.50,,0.00063949,,,66459.21,",
  "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb,Sep 03 2026 09:15:21,Completed,Purchase,-42.50,,0.00063363,0.00001000,,67073.84,",
  "33333333-3333-4333-8333-333333333333,Sep 05 2026 08:52:03,Completed,Deposit,212.50,,,,,,",
  `44444444-4444-4444-8444-444444444444,Sep 14 2026 15:14:35,Completed,Send,,,-0.01487199,,,,${SEND_TXID}`,
  "55555555-5555-4555-8555-555555555555,Sep 15 2026 09:15:20,Pending,Purchase,-65.00,,0.00097498,,,66668.03,",
  "66666666-6666-4666-8666-666666666666,Sep 16 2026 09:15:20,Failed,Purchase,-65.00,,0.00099036,,,65632.70,",
  "77777777-7777-4777-8777-777777777777,Sep 17 2026 09:15:20,Completed,Transfer,-65.00,,0.00097336,,,66778.99,",
  "88888888-8888-4888-8888-888888888888,NotADate,Completed,Purchase,-65.00,,0.00095292,,,68211.39,",
  "99999999-9999-4999-8999-999999999999,Sep 19 2026 09:15:20,Completed,Purchase,not-a-number,,0.00091779,,,70822.30,",
  "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa,Sep 20 2026 09:15:20,Completed,Purchase,,,0.00093050,,,69854.92,",
  ",Sep 21 2026 09:15:20,Completed,Purchase,-65.00,,0.00088846,,,73160.30,",
].join("\n");

export const STRIKE_CSV_INFLOWS = [
  HEADER,
  "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d,Jan 15 2025 10:20:30,Completed,Receive,,,0.00012345,,,,9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a9a",
  "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e,Feb 18 2025 14:45:00,Completed,Credit,,,0.00000042,,,,",
  "3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f,May 12 2025 08:30:45,Completed,Receive,,,0.00067890,,,,8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b8b",
].join("\n");

export const STRIKE_CSV_QUOTED_BOM_CRLF = `\uFEFF${[
  HEADER,
  '11111111-1111-4111-8111-111111111111,Sep 01 2026 09:15:20,Completed,Purchase,-42.50,,0.00063331,,"Bought, via an on-chain transaction",67107.74,',
].join("\r\n")}`;

export const STRIKE_CSV_CURRENT_DIALECT = [
  "Reference,Date & Time (UTC),Transaction Type,Amount EUR,Fee EUR,Amount BTC,Fee BTC,BTC Price,Destination,Description,Transaction Hash,Note",
  "dddddddd-dddd-4ddd-8ddd-dddddddddddd,Sep 01 2026 09:15:20,Purchase,-42.50,,0.00063331,,67107.74,,,,",
  "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee,Sep 02 2026 09:15:20,Deposit,212.50,,,,,,,,",
  `ffffffff-ffff-4fff-8fff-ffffffffffff,Sep 03 2026 09:15:20,Send,,,-0.01487199,,,,,${SEND_TXID},`,
  `cccccccc-cccc-4ccc-8ccc-cccccccccccc,Sep 04 2026 09:15:20,Receive,,,0.00054321,,,,,${RECEIVE_TXID},`,
].join("\n");

export const STRIKE_CSV_MISSING_COLUMNS =
  "id,date,kind,value\n1,2026-09-01,buy,100";
