import { expect, test } from "@playwright/test";
import { DATABASE_NAME } from "../src/lib/db/database-names";
import { readStoreRows, seedRealSentinelRows } from "./indexed-db";
import { skipDemoSeed } from "./ledger-helpers";
import { gotoSettled } from "./settle";

test.describe("mock page", () => {
  test("renders the translated heading", async ({ page }) => {
    await gotoSettled(page, "/mock");

    await expect(page.getByTestId("mock-title")).toHaveText(
      "API Mock Playground",
    );
  });

  test("renders health data served by the MSW handler", async ({ page }) => {
    await gotoSettled(page, "/mock");

    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });

    await expect(page.getByTestId("health-status")).toHaveText("ok");
  });

  test("values the demo seed at the mocked price and reports its holdings", async ({
    page,
  }) => {
    await gotoSettled(page, "/");

    const value = page.getByTestId("portfolio-value");

    await expect(value).toBeVisible();
    await expect(value).not.toHaveText("Unavailable");
    await expect(value).toHaveText("$1,693.98");

    const holdings = page.getByTestId("portfolio-holdings");

    await expect(holdings).toContainText("0.02754448 BTC");
    await expect(holdings).toContainText("2,754,448 sats");
  });
});

test.describe("when the demo seed cannot reach the local store", () => {
  test("names the demo seed instead of rendering nothing", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "indexedDB", { get: () => undefined });
    });

    await gotoSettled(page, "/");

    const alert = page.getByTestId("demo-seed-error");

    await expect(alert).toBeVisible();
    await expect(alert).toContainText("demo data did not load");
    await expect(page.getByRole("link", { name: "Home" })).toHaveCount(0);
  });
});

test.describe("with rows in the real database and mocking enabled", () => {
  test("shows the demo fixtures and leaves the real database unchanged", async ({
    page,
  }) => {
    await gotoSettled(page, "/");

    await seedRealSentinelRows(page);

    await gotoSettled(page, "/sources");
    await expect(page.getByText("Cold storage")).toBeVisible();
    await expect(page.getByText("Real only source")).toHaveCount(0);

    await gotoSettled(page, "/activity");
    await expect(page.getByTestId("activity-row").first()).toBeVisible();
    await expect(page.getByTestId("activity-row").first()).toContainText(
      "Strike",
    );
    await expect(page.getByText("Real only source")).toHaveCount(0);

    await gotoSettled(page, "/");
    await expect(page.getByTestId("portfolio-value")).toBeVisible();

    const realSources = await readStoreRows<{ id: string; label: string }>(
      page,
      "sources",
      DATABASE_NAME,
    );
    expect(realSources.map((source) => source.id)).toEqual(["src_real_only"]);
    expect(realSources[0]?.label).toBe("Real only source");

    const realEvents = await readStoreRows<{ id: string }>(
      page,
      "events",
      DATABASE_NAME,
    );
    expect(realEvents.map((event) => event.id)).toEqual(["evt_real_only"]);
  });
});

test.describe("when the demo seed never settles", () => {
  test.describe.configure({ retries: 0 });

  test("says the demo data is not loaded yet instead of rendering nothing", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      IDBFactory.prototype.open = (() => ({
        onsuccess: null,
        onerror: null,
        onblocked: null,
        onupgradeneeded: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      })) as unknown as IDBFactory["open"];
    });

    await page.addInitScript((delayMs: number) => {
      const register = ServiceWorkerContainer.prototype.register;

      ServiceWorkerContainer.prototype.register = function (
        this: ServiceWorkerContainer,
        scriptURL: string | URL,
        options?: RegistrationOptions,
      ): Promise<ServiceWorkerRegistration> {
        return new Promise((resolve) => {
          setTimeout(() => {
            resolve(register.call(this, scriptURL, options));
          }, delayMs);
        });
      };
    }, 2_000);

    await gotoSettled(page, "/");

    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });

    const alert = page.getByTestId("demo-seed-stalled");

    await expect(alert).toBeVisible();
    await expect(alert).toContainText("has not loaded yet");
    await expect(page.getByRole("link", { name: "Home" })).toHaveCount(0);
  });
});

test.describe("when the browser refuses the mock worker", () => {
  test.use({ serviceWorkers: "block" });

  test("names the worker instead of rendering nothing", async ({ page }) => {
    await skipDemoSeed(page);

    await gotoSettled(page, "/");

    const alert = page.getByTestId("mock-start-error");

    await expect(alert).toBeVisible();
    await expect(alert).toContainText("mock service worker did not start");
  });
});

test.describe("when the mock worker never starts", () => {
  test.describe.configure({ retries: 0 });

  test("says the mock worker has not started yet instead of rendering nothing", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      ServiceWorkerContainer.prototype.register = () =>
        new Promise<ServiceWorkerRegistration>(() => undefined);
    });

    await gotoSettled(page, "/");

    const alert = page.getByTestId("mock-worker-stalled");

    await expect(alert).toBeVisible();
    await expect(alert).toContainText("mock service worker is still starting");
    await expect(page.getByRole("link", { name: "Home" })).toHaveCount(0);
  });
});
