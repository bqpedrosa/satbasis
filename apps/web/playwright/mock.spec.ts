import { expect, test } from "@playwright/test";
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
