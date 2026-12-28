"use client";

import { type Currency, SUPPORTED_CURRENCIES } from "@satbasis/core";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { StorageWriteError } from "@/components/storage-write-error";
import { useTheme } from "@/components/theme-provider";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usePreferences } from "@/hooks/use-preferences";
import { isLocale, LOCALES } from "@/i18n";
import { noteStorageWrite, setCurrency, writeLocaleCookie } from "@/lib";
import { THEME_OPTIONS } from "../_lib/settings";

export const PreferencesCard = () => {
  const t = useTranslations("Settings.preferences");
  const { currency } = usePreferences();
  const locale = useLocale();
  const { theme, setTheme } = useTheme();
  const router = useRouter();
  const currencyId = useId();
  const localeId = useId();
  const themeId = useId();
  const [storageError, setStorageError] = useState(false);

  const currencyItems = SUPPORTED_CURRENCIES.map((value) => ({
    value,
    label: t(`currencies.${value}`),
  }));
  const localeItems = LOCALES.map((value) => ({
    value,
    label: t(`locales.${value}`),
  }));
  const themeItems = THEME_OPTIONS.map((value) => ({
    value,
    label: t(`themes.${value}`),
  }));

  const handleCurrencyChange = (next: Currency | null) => {
    if (next === null) {
      return;
    }

    try {
      setCurrency(next);
    } catch {
      setStorageError(true);
      return;
    }

    setStorageError(false);
    void noteStorageWrite();
  };

  const handleThemeChange = (next: unknown) => {
    if (next !== "system" && next !== "light" && next !== "dark") {
      return;
    }

    setTheme(next);
  };

  const handleLocaleChange = (next: unknown) => {
    if (!isLocale(next)) {
      return;
    }

    writeLocaleCookie(next);
    router.refresh();
  };

  return (
    <Card data-testid="settings-preferences">
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor={currencyId}>{t("currency")}</Label>
          <Select
            items={currencyItems}
            value={currency}
            onValueChange={handleCurrencyChange}
          >
            <SelectTrigger id={currencyId} data-testid="settings-currency">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {currencyItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{t("currencyHelp")}</p>
          {storageError ? (
            <StorageWriteError testId="settings-currency-error" />
          ) : null}
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={localeId}>{t("locale")}</Label>
          <Select
            items={localeItems}
            value={locale}
            onValueChange={handleLocaleChange}
          >
            <SelectTrigger id={localeId} data-testid="settings-locale">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {localeItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{t("localeHelp")}</p>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={themeId}>{t("theme")}</Label>
          <Select
            items={themeItems}
            value={theme}
            onValueChange={handleThemeChange}
          >
            <SelectTrigger id={themeId} data-testid="settings-theme">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {themeItems.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{t("themeHelp")}</p>
        </div>
      </CardContent>
    </Card>
  );
};
