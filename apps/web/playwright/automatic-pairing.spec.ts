import { expect, test } from "@playwright/test";
import type { LedgerEvent, Source } from "@satbasis/core";
import { readStoreRows } from "./indexed-db";
import {
  importStatement,
  seedPreferences,
  skipDemoSeed,
} from "./ledger-helpers";
import { gotoSettled } from "./settle";

const HEADER =
  "Transaction ID,Time (UTC),Status,Transaction Type,Amount EUR,Fee EUR,Amount BTC,Fee BTC,Description,Exchange Rate,Transaction Hash";

const TXID = "ad".repeat(32);

const SEND_STATEMENT = [
  HEADER,
  `a1111111-1111-4111-8111-111111111111,Jun 02 2023 12:00:00,Completed,Send,,,-0.00200000,,,,${TXID}`,
].join("\n");

const RECEIVE_STATEMENT = [
  HEADER,
  `a2222222-2222-4222-8222-222222222222,Jun 02 2023 12:05:00,Completed,Receive,,,0.00150000,,,,${TXID}`,
].join("\n");

test("pairs a Send and a Receive with the same transaction hash across two imported sources", async ({
  page,
}) => {
  await skipDemoSeed(page);
  await seedPreferences(page);

  await gotoSettled(page, "/sources");
  await importStatement(page, "send.csv", SEND_STATEMENT, "Send exchange", 1);
  await importStatement(
    page,
    "receive.csv",
    RECEIVE_STATEMENT,
    "Receive exchange",
    1,
    { asNewAccount: true },
  );

  const sources = await readStoreRows<Source>(page, "sources");

  expect(sources.filter((source) => source.kind === "wallet")).toEqual([]);

  const events = await readStoreRows<LedgerEvent>(page, "events");
  const transfers = events.filter((event) => event.txid === TXID);
  const outflow = transfers.find((event) => event.type === "selfTransferOut");
  const inflow = transfers.find((event) => event.type === "selfTransferIn");

  if (
    outflow?.type !== "selfTransferOut" ||
    inflow?.type !== "selfTransferIn"
  ) {
    throw new Error("the two imports should store a Send and a Receive");
  }

  expect(transfers).toHaveLength(2);
  expect(outflow).toMatchObject({
    pairingStatus: "paired",
    pairedEventId: inflow.id,
  });
  expect(inflow).toMatchObject({
    pairingStatus: "paired",
    pairedEventId: outflow.id,
  });

  await gotoSettled(page, "/activity");

  await expect(
    page
      .getByTestId("activity-row")
      .filter({ hasText: "-₿0.00200000" })
      .filter({ hasText: "Send exchange" }),
  ).toContainText("Paired");
  await expect(
    page.getByTestId("activity-row").filter({ hasText: "+₿0.00150000" }),
  ).toHaveCount(0);

  await gotoSettled(page, "/");

  await expect(page.getByTestId("portfolio-breakdown")).toBeVisible();
  await expect(
    page.getByRole("link", {
      name: /double-counted|still counted as yours/,
    }),
  ).toHaveCount(0);
});
