import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { headers } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { LocalStoreProvider } from "@/components/local-store-provider";
import { MockProvider } from "@/components/mock-provider";
import { QueryProvider } from "@/components/query-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { CSP_NONCE_HEADER, env, THEME_BOOTSTRAP_SCRIPT } from "@/lib";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");

  return {
    title: t("title"),
    description: t("description"),
  };
}

export default async function RootLayout({
  children,
}: Readonly<LayoutProps<"/">>) {
  const locale = await getLocale();
  const apiMockingEnabled = env.NEXT_PUBLIC_API_MOCKING === "enabled";
  const nonce = (await headers()).get(CSP_NONCE_HEADER) ?? undefined;

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <body>
        <script nonce={nonce}>{THEME_BOOTSTRAP_SCRIPT}</script>
        <ThemeProvider>
          <NextIntlClientProvider>
            <QueryProvider>
              <MockProvider enabled={apiMockingEnabled}>
                <LocalStoreProvider demo={apiMockingEnabled}>
                  {children}
                </LocalStoreProvider>
              </MockProvider>
            </QueryProvider>
          </NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
