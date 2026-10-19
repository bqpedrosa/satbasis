import { render, screen } from "@testing-library/react";
import { makeDemoLedgerEvents } from "@zk-sats/core/fixtures";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import messages from "../../../../../messages/en.json";
import { LedgerEventDetail } from "./ledger-event-detail";

const failing = vi.hoisted(() => ({ current: true }));

vi.mock("@/hooks", () => {
  const mutation = () => ({
    isError: failing.current,
    isPending: false,
    mutate: vi.fn(),
  });

  return {
    useClassifyLedgerEvent: mutation,
    usePairLedgerEvents: mutation,
    useUnpairLedgerEvent: mutation,
  };
});

const events = makeDemoLedgerEvents();
const eventById = (id: string) =>
  events.find((event) => event.id === id) ?? null;

const renderDetail = (id: string) => {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <LedgerEventDetail
        event={eventById(id)}
        events={events}
        onClose={vi.fn()}
      />
    </NextIntlClientProvider>,
  );
};

afterEach(() => {
  failing.current = true;
});

describe("LedgerEventDetail storage write failures", () => {
  it("surfaces a failed classification at the classify control", () => {
    renderDetail("evt_receipt_unknown");

    expect(screen.getByTestId("activity-classify-error")).toHaveTextContent(
      "Couldn't save that change in this browser.",
    );
  });

  it("surfaces a failed pairing at the link control", () => {
    renderDetail("evt_transfer_out_unpaired");

    expect(screen.getByTestId("activity-link-error")).toHaveTextContent(
      "Couldn't save that change in this browser.",
    );
  });

  it("surfaces a failed unpairing at the unlink control", () => {
    renderDetail("evt_transfer_out_paired");

    expect(screen.getByTestId("activity-unlink-error")).toHaveTextContent(
      "Couldn't save that change in this browser.",
    );
  });

  it("says nothing when the write succeeded", () => {
    failing.current = false;

    renderDetail("evt_receipt_unknown");

    expect(
      screen.queryByTestId("activity-classify-error"),
    ).not.toBeInTheDocument();
  });
});
