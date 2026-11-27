import type { Page, Response } from "@playwright/test";

const isSettled = () => {
  const gates = Array.from(document.querySelectorAll("[data-gate-state]"));

  return (
    gates.length > 0 &&
    !gates.some((gate) => gate.getAttribute("data-gate-state") === "starting")
  );
};

export const gotoSettled = async (
  page: Page,
  url: string,
): Promise<Response | null> => {
  const response = await page.goto(url);

  await page.waitForFunction(isSettled);

  return response;
};

export const reloadSettled = async (page: Page): Promise<Response | null> => {
  const response = await page.reload();

  await page.waitForFunction(isSettled);

  return response;
};
