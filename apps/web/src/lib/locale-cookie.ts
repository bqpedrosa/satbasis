import { LOCALE_COOKIE } from "@/i18n";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export const writeLocaleCookie = (locale: string | null): void => {
  if (typeof document === "undefined") {
    return;
  }

  const maxAge = locale === null ? 0 : ONE_YEAR_SECONDS;

  document.cookie = `${LOCALE_COOKIE}=${locale ?? ""}; path=/; max-age=${maxAge}; samesite=lax`;
};
