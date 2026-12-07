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
