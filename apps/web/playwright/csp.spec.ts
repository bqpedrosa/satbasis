import { createServer } from "node:http";
import { expect, type Page, test } from "@playwright/test";

const DOCUMENT_PATHS = ["/", "/mock", "/no-such-path"] as const;
const SCREENS = ["/", "/activity", "/sources", "/settings"] as const;
const HOST_PATH = "/host.html";

const startHostServer = async (
  appUrl: string,
): Promise<{ origin: string; close: () => void }> => {
  const server = createServer((request, response) => {
    const framed = (request.url ?? "").endsWith("/control.html")
      ? '<p id="control">control loaded</p>'
      : `<iframe id="control" src="/control.html"></iframe><iframe id="app" src="${appUrl}"></iframe>`;

    response.writeHead(200, { "content-type": "text/html" });
    response.end(`<!doctype html><html><body>${framed}</body></html>`);
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  const port =
    typeof address === "object" && address !== null ? address.port : 0;

  return {
    origin: `http://127.0.0.1:${port}`,
    close: () => {
      server.close();
    },
  };
};

const headerOf = async (
  response: Awaited<ReturnType<Page["goto"]>>,
  name: string,
): Promise<string[]> =>
  ((await response?.headersArray()) ?? [])
    .filter((header) => header.name.toLowerCase() === name)
    .map((header) => header.value);

const policyOf = async (
  response: Awaited<ReturnType<Page["goto"]>>,
): Promise<string[]> => headerOf(response, "content-security-policy");

const nonceOf = (policy: string): string | null =>
  policy.match(/'nonce-([^']+)'/)?.[1] ?? null;

const directiveOf = (policy: string, name: string): string =>
  policy.split("; ").find((directive) => directive.startsWith(`${name} `)) ??
  "";

const watchViolations = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    const store = window as Window & { __cspViolations?: string[] };

    store.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      store.__cspViolations?.push(
        `${event.violatedDirective} ${event.blockedURI} ${event.sourceFile}:${event.lineNumber} ${event.sample}`,
      );
    });
  });
};

const violations = async (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const store = window as Window & { __cspViolations?: string[] };

    return store.__cspViolations ?? [];
  });

const documentNonces = async (page: Page): Promise<string[]> =>
  page
    .locator("script[nonce]")
    .evaluateAll((scripts) => [
      ...new Set(
        scripts.map(
          (script) => (script as HTMLScriptElement).nonce || "missing",
        ),
      ),
    ]);

test.describe("content security policy", () => {
  for (const path of DOCUMENT_PATHS) {
    test(`answers ${path} with one policy naming its scripts' nonce`, async ({
      page,
    }) => {
      const policies = await policyOf(await page.goto(path));

      expect(policies).toHaveLength(1);

      const policy = policies[0] ?? "";
      const nonce = nonceOf(policy);

      expect(nonce).not.toBeNull();
      expect(directiveOf(policy, "connect-src")).toBe(
        "connect-src 'self' https://api.strike.me",
      );
      expect(policy).not.toContain("'unsafe-eval'");
      expect(await documentNonces(page)).toEqual([nonce]);
    });
  }

  for (const path of DOCUMENT_PATHS) {
    test(`answers ${path} with the document security headers`, async ({
      page,
    }) => {
      const response = await page.goto(path);

      expect(await headerOf(response, "x-content-type-options")).toEqual([
        "nosniff",
      ]);
      expect(await headerOf(response, "referrer-policy")).toEqual([
        "strict-origin-when-cross-origin",
      ]);
      expect(await headerOf(response, "permissions-policy")).toEqual([
        "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
      ]);
    });
  }

  test("renders each document request with a fresh nonce", async ({ page }) => {
    const first = nonceOf((await policyOf(await page.goto("/")))[0] ?? "");
    const second = nonceOf((await policyOf(await page.goto("/")))[0] ?? "");

    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(first).not.toBe(second);
  });

  test("raises no violation on the screens the app renders", async ({
    page,
  }) => {
    await watchViolations(page);

    for (const path of SCREENS) {
      await page.goto(path);

      await expect(
        page.getByRole("heading", { level: 1 }).first(),
      ).toBeVisible();
      expect(await violations(page)).toEqual([]);
    }

    await page.goto("/");
    await page.getByRole("link", { name: "Activity" }).click();
    await expect(page).toHaveURL(/\/activity$/);
    await expect(
      page.getByRole("heading", { name: "Activity", level: 1 }),
    ).toBeVisible();
    expect(await violations(page)).toEqual([]);
  });

  test("applies a stored theme", async ({ page }) => {
    await watchViolations(page);
    await page.addInitScript(() => {
      window.localStorage.setItem("theme", "dark");
    });

    await page.goto("/settings");

    await expect(page.locator("html")).toHaveClass(/dark/);
    expect(await violations(page)).toEqual([]);
  });

  test("starts the mock worker and serves an intercepted call", async ({
    page,
  }) => {
    await watchViolations(page);

    await page.goto("/mock");

    await expect(page.getByTestId("mock-title")).toHaveText(
      "API Mock Playground",
    );
    await expect(page.getByTestId("health-status")).toHaveText("ok");
    expect(await violations(page)).toEqual([]);
  });
});

test.describe("framing", () => {
  test.describe.configure({ retries: 0 });

  test("refuses a document framed by a page from another origin", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];

    page.on("console", (message) => {
      if (message.type() === "error") {
        consoleErrors.push(message.text());
      }
    });

    await page.goto("/");

    const appUrl = `${new URL(page.url()).origin}/`;
    const host = await startHostServer(appUrl);

    try {
      await page.goto(`${host.origin}${HOST_PATH}`);

      await expect(
        page.frameLocator("#control").locator("#control"),
      ).toHaveText("control loaded");

      await expect
        .poll(() =>
          consoleErrors.some((text) => text.includes("frame-ancestors 'none'")),
        )
        .toBe(true);

      expect(page.frames().map((frame) => frame.url())).toContain(
        "chrome-error://chromewebdata/",
      );
    } finally {
      host.close();
    }
  });
});
