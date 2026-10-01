// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { LOCALE_COOKIE } from "@/i18n";
import { writeLocaleCookie } from "./locale-cookie";

const readCookie = (): string | null => {
  const entry = document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(`${LOCALE_COOKIE}=`));

  return entry === undefined ? null : entry.slice(LOCALE_COOKIE.length + 1);
};

describe("writeLocaleCookie", () => {
  beforeEach(() => {
    writeLocaleCookie(null);
  });

  it("writes and clears the locale cookie", () => {
    writeLocaleCookie("en");

    expect(readCookie()).toBe("en");

    writeLocaleCookie(null);

    expect(readCookie()).toBeNull();
  });
});
