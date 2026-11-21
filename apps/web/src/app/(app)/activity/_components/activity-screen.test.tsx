import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import messages from "../../../../../messages/en.json";
import { ActivityScreen } from "./activity-screen";

const { queryEvents } = vi.hoisted(() => ({ queryEvents: vi.fn() }));
const { useOnlineStatus } = vi.hoisted(() => ({ useOnlineStatus: vi.fn() }));

vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  queryEvents,
}));
vi.mock("@/hooks/use-online-status", () => ({ useOnlineStatus }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/activity",
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

const renderScreen = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <ActivityScreen />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
};

beforeEach(() => {
  vi.clearAllMocks();
  useOnlineStatus.mockReturnValue(true);
});

describe("ActivityScreen states", () => {
  it("renders the table skeleton while the store read is pending", () => {
    queryEvents.mockReturnValue(new Promise(() => undefined));

    renderScreen();

    expect(screen.getByTestId("activity-loading")).toBeInTheDocument();
  });

  it("renders the error card when the store read fails", async () => {
    queryEvents.mockRejectedValue(new Error("store unavailable"));

    renderScreen();

    expect(await screen.findByTestId("activity-error")).toHaveTextContent(
      "Couldn't load your activity.",
    );
  });

  it("renders the offline message when the store read fails offline", async () => {
    useOnlineStatus.mockReturnValue(false);
    queryEvents.mockRejectedValue(new Error("store unavailable"));

    renderScreen();

    expect(await screen.findByTestId("activity-error")).toHaveTextContent(
      "You're offline",
    );
  });

  it("renders the empty state when the store has no matching events", async () => {
    queryEvents.mockResolvedValue({
      data: [],
      pagination: { nextCursor: null, prevCursor: null, hasNextPage: false },
    });

    renderScreen();

    expect(await screen.findByTestId("activity-empty")).toHaveTextContent(
      "No transactions match this filter.",
    );
  });
});
