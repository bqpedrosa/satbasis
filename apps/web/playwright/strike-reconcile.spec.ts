import { expect, type Page, test } from "@playwright/test";
import { gotoSettled, reloadSettled } from "./settle";
import { addStrikeKey } from "./strike-key-helpers";

const API_KEY = "fake-strike-key-for-tests";

const openReconcile = async (page: Page, label: string): Promise<void> => {
  await page
    .getByRole("button", { name: `Reconcile ${label} against Strike` })
    .click();
  await expect(page.getByTestId("source-reconciliation-dialog")).toBeVisible();
};

const addAccount = async (page: Page): Promise<void> => {
  await addStrikeKey(page, {
    label: "Strike live",
    apiKey: API_KEY,
    optIn: false,
    newAccount: true,
  });
};

test("checks an account against Strike and states the stored record on the next visit", async ({
  page,
}) => {
  await gotoSettled(page, "/sources");
  await addAccount(page);

  await openReconcile(page, "Strike live");

  await expect(page.getByTestId("reconcile-never-checked")).toBeVisible();
  expect(
    await page.getByTestId("source-reconciliation-dialog").textContent(),
  ).not.toContain(API_KEY);

  await page.getByTestId("reconcile-run").click();
  await expect(page.getByTestId("reconcile-match")).toBeVisible();

  await reloadSettled(page);
  await openReconcile(page, "Strike live");

  await expect(page.getByTestId("reconcile-checked-at")).toBeVisible();
  await expect(page.getByTestId("reconcile-match")).toBeVisible();
});

test("names the trading figure, the Stack total and the four figures beside a difference", async ({
  page,
}) => {
  await gotoSettled(page, "/sources?strike=stack");
  await addAccount(page);

  await openReconcile(page, "Strike live");
  await page.getByTestId("reconcile-run").click();

  await expect(page.getByTestId("reconcile-trading")).toContainText("0 sats");
  await expect(page.getByTestId("reconcile-stack-total")).toContainText(
    "50,000 sats",
  );
  await expect(page.getByTestId("reconcile-stack")).toContainText(
    "Vacation: 50,000 sats",
  );
  await expect(page.getByTestId("reconcile-exchange")).toContainText(
    "50,000 sats",
  );
  await expect(page.getByTestId("reconcile-difference")).toBeVisible();
  await expect(page.getByTestId("reconcile-explain-pending")).toContainText(
    "10,000 sats",
  );
  await expect(page.getByTestId("reconcile-explain-reserved")).toContainText(
    "20,000 sats",
  );
  await expect(page.getByTestId("reconcile-explain-outgoing")).toContainText(
    "30,000 sats",
  );
  await expect(page.getByTestId("reconcile-explain-available")).toContainText(
    "70,000 sats",
  );
});

test("scrolls an overflowing record until its last deposit line is inside the dialog", async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await gotoSettled(page, "/sources?strike=depositOverflow");
  await addAccount(page);

  await openReconcile(page, "Strike live");
  await page.getByTestId("reconcile-run").click();

  const deposits = page.getByTestId("reconcile-deposit-notImported");
  await expect(deposits).toHaveCount(40);
  await expect(page.getByTestId("reconcile-checked-at")).toBeVisible();
  await expect(page.getByTestId("reconcile-trading")).toContainText("0 sats");
  await expect(page.getByTestId("reconcile-stack-total")).toContainText(
    "50,000 sats",
  );
  await expect(page.getByTestId("reconcile-stack")).toContainText(
    "Vacation: 50,000 sats",
  );
  await expect(page.getByTestId("reconcile-ledger")).toBeVisible();
  await expect(page.getByTestId("reconcile-exchange")).toContainText(
    "50,000 sats",
  );
  await expect(page.getByTestId("reconcile-difference")).toBeVisible();
  await expect(page.getByTestId("reconcile-explain-pending")).toContainText(
    "10,000 sats",
  );
  await expect(page.getByTestId("reconcile-explain-reserved")).toContainText(
    "20,000 sats",
  );
  await expect(page.getByTestId("reconcile-explain-outgoing")).toContainText(
    "30,000 sats",
  );
  await expect(page.getByTestId("reconcile-explain-available")).toContainText(
    "70,000 sats",
  );
  await expect(page.locator('[data-slot="dialog-title"]')).toBeVisible();
  await expect(page.locator('[data-slot="dialog-description"]')).toBeVisible();
  await expect(page.getByTestId("reconcile-run")).toBeVisible();

  const dialogBody = page.locator('[data-slot="dialog-body"]');
  const lastDeposit = deposits.last();
  const beforeOverflow = await dialogBody.evaluate((element) => ({
    scrollHeight: element.scrollHeight,
    clientHeight: element.clientHeight,
  }));
  expect(beforeOverflow.scrollHeight).toBeGreaterThan(
    beforeOverflow.clientHeight,
  );

  const bodyBefore = await dialogBody.boundingBox();
  const lastBefore = await lastDeposit.boundingBox();
  expect(bodyBefore).not.toBeNull();
  expect(lastBefore).not.toBeNull();
  if (bodyBefore === null || lastBefore === null) {
    throw new Error("dialog body or last deposit line has no box");
  }
  expect(lastBefore.y + lastBefore.height).toBeGreaterThan(
    bodyBefore.y + bodyBefore.height,
  );

  await dialogBody.evaluate((element) => {
    element.scrollTop = element.scrollHeight;
  });

  const bodyAfter = await dialogBody.boundingBox();
  const lastAfter = await lastDeposit.boundingBox();
  expect(bodyAfter).not.toBeNull();
  expect(lastAfter).not.toBeNull();
  if (bodyAfter === null || lastAfter === null) {
    throw new Error("dialog body or last deposit line has no box");
  }
  expect(lastAfter.y).toBeGreaterThanOrEqual(bodyAfter.y);
  expect(lastAfter.y + lastAfter.height).toBeLessThanOrEqual(
    bodyAfter.y + bodyAfter.height + 1,
  );

  await expect(page.locator('[data-slot="dialog-title"]')).toBeVisible();
  await expect(page.locator('[data-slot="dialog-description"]')).toBeVisible();
  await expect(page.getByTestId("reconcile-run")).toBeVisible();
  const dialog = page.getByTestId("source-reconciliation-dialog");
  const dialogBox = await dialog.boundingBox();
  const buttonBox = await page.getByTestId("reconcile-run").boundingBox();
  expect(dialogBox).not.toBeNull();
  expect(buttonBox).not.toBeNull();
  if (dialogBox === null || buttonBox === null) {
    throw new Error("dialog or check button has no box");
  }
  expect(dialogBox.height).toBeLessThanOrEqual(568);
  expect(buttonBox.y).toBeGreaterThanOrEqual(dialogBox.y);
  expect(buttonBox.y + buttonBox.height).toBeLessThanOrEqual(
    dialogBox.y + dialogBox.height,
  );
});

for (const [scenario, testId] of [
  ["refused", "reconcile-refused"],
  ["rateLimited", "reconcile-rateLimited"],
  ["unreachable", "reconcile-unreachable"],
  ["unusable", "reconcile-unusableAnswer"],
  ["unreadable", "reconcile-unusableAnswer"],
] as const) {
  test(`states ${testId} when the host answers ${scenario}`, async ({
    page,
  }) => {
    await gotoSettled(page, `/sources?strike=${scenario}`);
    await addAccount(page);

    await openReconcile(page, "Strike live");
    await page.getByTestId("reconcile-run").click();

    await expect(page.getByTestId(testId)).toBeVisible();
    await expect(page.getByTestId("reconcile-checked-at")).toHaveCount(0);
  });
}

test("states no key for an account the device holds no key for", async ({
  page,
}) => {
  await gotoSettled(page, "/sources");

  await expect(
    page.getByRole("button", { name: "Reconcile Cold storage against Strike" }),
  ).toHaveCount(0);

  await openReconcile(page, "Strike");
  await page.getByTestId("reconcile-run").click();

  await expect(page.getByTestId("reconcile-noKey")).toBeVisible();
});
