import type {
  Currency,
  FxSeries,
  LedgerEvent,
  MovementSummary,
  PriceSeries,
  Source,
  TransferGroup,
} from "@satbasis/core";
import {
  makeDemoLedgerEvents,
  makeDemoSources,
  makeExcessPair,
  makeShortfallMovement,
} from "@satbasis/core/fixtures";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import messages from "../../../../../messages/en.json";
import {
  flooredOutflowEvent,
  pendingInflowEvent,
  pendingOutflowEvent,
  receiptWithoutAmount,
} from "../../../../test/ledger-helpers";
import type { ResidueReading } from "../_lib/activity";
import { LedgerEventDetail } from "./ledger-event-detail";

const state = vi.hoisted(() => ({
  failing: true,
  summary: null as MovementSummary | null,
  deleteEvent: vi.fn(),
  reassignEvent: vi.fn(),
  editEvent: vi.fn(() => Promise.resolve(null)),
}));

vi.mock("@/hooks", () => {
  const mutation = () => ({
    isError: state.failing,
    isPending: false,
    mutate: vi.fn(),
  });

  return {
    useClassifyLedgerEvent: mutation,
    useDeclareDisposal: mutation,
    useEditLedgerEventText: () => ({
      ...mutation(),
      mutateAsync: state.editEvent,
    }),
    useGroupLedgerEvents: mutation,
    useGroupSummary: () => ({ summary: state.summary, isPending: false }),
    usePairLedgerEvents: mutation,
    useReassignLedgerEvent: () => ({
      ...mutation(),
      mutate: state.reassignEvent,
    }),
    useUngroupLedgerEvent: mutation,
    useUnpairLedgerEvent: mutation,
  };
});

const demoEvents = makeDemoLedgerEvents();

type DetailInputs = {
  displayCurrency?: Currency;
  prices?: PriceSeries;
  fx?: FxSeries;
};

const detailTree = (
  id: string,
  events: readonly LedgerEvent[] = demoEvents,
  groups: readonly TransferGroup[] = [],
  residue: ResidueReading | null = null,
  storedSources: readonly Source[] | null = makeDemoSources(),
  inputs: DetailInputs = {},
) => (
  <NextIntlClientProvider locale="en" messages={messages}>
    <LedgerEventDetail
      event={events.find((event) => event.id === id) ?? null}
      events={[...events]}
      groups={groups}
      storedSources={storedSources}
      residue={residue}
      displayCurrency={inputs.displayCurrency}
      prices={inputs.prices}
      fx={inputs.fx}
      isDeletePending={false}
      isDeleteError={false}
      onDelete={state.deleteEvent}
      onClose={vi.fn()}
    />
  </NextIntlClientProvider>
);

const renderDetail = (
  id: string,
  events: readonly LedgerEvent[] = demoEvents,
  groups: readonly TransferGroup[] = [],
  residue: ResidueReading | null = null,
  storedSources: readonly Source[] | null = makeDemoSources(),
  inputs: DetailInputs = {},
) => render(detailTree(id, events, groups, residue, storedSources, inputs));

const selectEveryCandidate = () => {
  for (const checkbox of screen.getAllByRole("checkbox")) {
    fireEvent.click(checkbox);
  }
};

type ShortfallMovement = ReturnType<typeof makeShortfallMovement>;

const onlyOutflow = (movement: ShortfallMovement) => {
  const outflow = movement.outflows[0];

  if (outflow === undefined) {
    throw new Error("the fixture must carry an outflow");
  }

  return outflow;
};

const shortfallGroup = (movement: ShortfallMovement): TransferGroup => ({
  id: "grp_shortfall",
  createdAt: 1,
  updatedAt: 1,
  outflowEventIds: movement.outflows.map((event) => event.id),
  inflowEventIds: movement.inflows.map((event) => event.id),
  redecidedInflowIds: [],
});

afterEach(() => {
  state.failing = true;
  state.summary = null;
  state.deleteEvent.mockReset();
  state.reassignEvent.mockReset();
  state.editEvent.mockReset();
  state.editEvent.mockImplementation(() => Promise.resolve(null));
});

const sourceRowOf = (): HTMLElement => {
  const row = screen.getByText("Source").parentElement;

  if (row === null) {
    throw new Error("the sheet must render a Source row");
  }

  return row;
};

describe("LedgerEventDetail sheet geometry", () => {
  it("renders the event title, amount and controls with the full-width-below-sm call-site override", () => {
    const buy = renderDetail("evt_buy_1");
    const dialog = screen.getByRole("dialog");

    expect(dialog).toHaveClass(
      "overflow-y-auto",
      "data-[side=right]:w-full",
      "data-[side=right]:sm:max-w-sm",
    );
    expect(within(dialog).getByText("Acquisition")).toBeInTheDocument();
    expect(
      within(dialog).getByTestId("activity-detail-amount"),
    ).toHaveTextContent("€65.00");
    expect(
      within(dialog).getByTestId("activity-edit-open"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByTestId("activity-delete-open"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByTestId("activity-reassign-select"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "Close" }),
    ).toBeInTheDocument();
    buy.unmount();

    const transfer = renderDetail("evt_transfer_out_pending", [
      ...demoEvents,
      pendingOutflowEvent(demoEvents),
    ]);
    const transferDialog = screen.getByRole("dialog");

    expect(
      within(transferDialog).getByTestId("activity-link-candidate"),
    ).toBeInTheDocument();
    expect(
      within(transferDialog).getByTestId("activity-declare-disposal"),
    ).toBeInTheDocument();
    transfer.unmount();

    const excess = makeExcessPair();
    const excessView = renderDetail(excess.outflow.id, excess.events);
    const excessDialog = screen.getByRole("dialog");

    expect(
      within(excessDialog).getByTestId("activity-group-candidate"),
    ).toBeInTheDocument();
    expect(
      within(excessDialog).getByTestId("activity-group-confirm"),
    ).toBeInTheDocument();
    excessView.unmount();

    const receipt = renderDetail("evt_receipt_unknown");

    expect(
      within(screen.getByRole("dialog")).getByTestId(
        "activity-classify-confirm",
      ),
    ).toBeInTheDocument();
    receipt.unmount();

    const paired = renderDetail("evt_transfer_out_paired");

    expect(
      within(screen.getByRole("dialog")).getByTestId("activity-unlink"),
    ).toBeInTheDocument();
    paired.unmount();

    const movement = makeShortfallMovement();
    const outflow = onlyOutflow(movement);
    const grouped = renderDetail(outflow.id, movement.events, [
      shortfallGroup(movement),
    ]);

    expect(
      within(screen.getByRole("dialog")).getByTestId("activity-ungroup"),
    ).toBeInTheDocument();
    grouped.unmount();
  });
});

describe("LedgerEventDetail source row", () => {
  it("qualifies a source that is gone", () => {
    const events = demoEvents.map((event) =>
      event.id === "evt_buy_1" ? { ...event, sourceId: "src_gone" } : event,
    );

    renderDetail("evt_buy_1", events);

    expect(sourceRowOf()).toHaveTextContent("Strike (removed source)");
  });

  it("leaves a source that resolves unqualified", () => {
    renderDetail("evt_buy_1");

    expect(sourceRowOf()).toHaveTextContent("Strike");
    expect(sourceRowOf()).not.toHaveTextContent("removed source");
  });

  it("leaves a source that is gone unqualified while the stored set is unknown", () => {
    const events = demoEvents.map((event) =>
      event.id === "evt_buy_1" ? { ...event, sourceId: "src_gone" } : event,
    );

    renderDetail("evt_buy_1", events, [], null, null);

    expect(sourceRowOf()).toHaveTextContent("Strike");
    expect(sourceRowOf()).not.toHaveTextContent("removed source");
  });
});

describe("LedgerEventDetail offer on a pending transfer", () => {
  it("offers a link without offering an unlink", () => {
    const events = [...demoEvents, pendingOutflowEvent(demoEvents)];

    renderDetail("evt_transfer_out_pending", events);

    expect(screen.getByTestId("activity-link-candidate")).toBeInTheDocument();
    expect(screen.queryByTestId("activity-unlink")).not.toBeInTheDocument();
  });

  it("offers the declaration on a pending outflow and on nothing else", () => {
    const events = [
      ...demoEvents,
      pendingOutflowEvent(demoEvents),
      pendingInflowEvent(demoEvents),
    ];

    const pending = renderDetail("evt_transfer_out_pending", events);

    expect(screen.getByTestId("activity-declare-disposal")).toBeInTheDocument();
    pending.unmount();

    for (const id of [
      "evt_transfer_in_pending",
      "evt_transfer_out_paired",
      "evt_transfer_out_unpaired",
    ]) {
      const view = renderDetail(id, events);

      expect(
        screen.queryByTestId("activity-declare-disposal"),
      ).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it("never offers the declaration again on a declared row, whose link panel stays", () => {
    const declared: LedgerEvent = {
      ...pendingOutflowEvent(demoEvents),
      pairingStatus: "disposed",
    } as LedgerEvent;
    const events = [...demoEvents, declared];

    renderDetail(declared.id, events);

    expect(
      screen.queryByTestId("activity-declare-disposal"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("activity-link-confirm")).toBeInTheDocument();
  });
});

describe("LedgerEventDetail amount", () => {
  it.each([
    "evt_transfer_out_pending",
    "evt_transfer_out_paired",
    "evt_transfer_out_unpaired",
    "evt_transfer_in_pending",
    "evt_transfer_in_paired",
    "evt_transfer_in_unpaired",
  ])("explains the absent amount on a transfer (%s)", (id) => {
    const events = [
      ...demoEvents,
      pendingOutflowEvent(demoEvents),
      pendingInflowEvent(demoEvents),
    ];

    renderDetail(id, events);

    expect(
      screen.getByTestId("activity-detail-amount-missing"),
    ).toHaveTextContent("No fiat amount was recorded for this event.");
    expect(
      screen.queryByTestId("activity-detail-amount"),
    ).not.toBeInTheDocument();
  });

  it("explains the absent amount on an event whose amount no source recorded", () => {
    const events = [...demoEvents, receiptWithoutAmount(demoEvents)];

    renderDetail("evt_receipt_without_amount", events);

    expect(
      screen.getByTestId("activity-detail-amount-missing"),
    ).toHaveTextContent("No fiat amount was recorded for this event.");
    expect(
      screen.queryByTestId("activity-detail-amount"),
    ).not.toBeInTheDocument();
  });

  it("shows a recorded zero as a figure, not as an absent amount", () => {
    renderDetail("evt_receipt_unknown");

    expect(screen.getByTestId("activity-detail-amount")).toHaveTextContent(
      "€0.00",
    );
    expect(
      screen.queryByTestId("activity-detail-amount-missing"),
    ).not.toBeInTheDocument();
  });

  it("shows the figure in place of the explanation when the event carries one", () => {
    renderDetail("evt_buy_1");

    expect(screen.getByTestId("activity-detail-amount")).toHaveTextContent(
      "€65.00",
    );
    expect(
      screen.queryByTestId("activity-detail-amount-missing"),
    ).not.toBeInTheDocument();
  });
});

describe("LedgerEventDetail signed BTC amount", () => {
  it.each([
    ["evt_buy_1", "+₿0.00116300"],
    ["evt_sale_1", "-₿0.00100000"],
  ])(
    "renders %s with a decorative SVG and the unchanged signed text",
    (id, expected) => {
      renderDetail(id);

      const amount = screen.getByTestId("signed-btc-amount");

      expect(amount.textContent).toBe(expected);
      expect(amount.querySelector("svg")).toHaveAttribute(
        "aria-hidden",
        "true",
      );
      expect(within(amount).getByText("₿")).toHaveClass("sr-only");
    },
  );

  it("keeps the link candidate label as the plain signed BTC string", async () => {
    renderDetail("evt_transfer_out_unpaired");

    fireEvent.click(screen.getByTestId("activity-link-candidate"));
    const option = await screen.findByRole("option");

    expect(option.textContent).toContain("+₿0.00250000");
    expect(option.querySelector("svg")).toBeNull();
  });
});

describe("LedgerEventDetail unlink", () => {
  it("tells the person the sats stay counted when unlinking", () => {
    renderDetail("evt_transfer_out_paired");

    expect(screen.getByTestId("activity-unlink-consequence")).toHaveTextContent(
      "The sats stay counted in your holdings; nothing is realised.",
    );
    expect(screen.getByTestId("activity-unlink")).toBeInTheDocument();
  });

  it("offers no unlink on a dismissed row, which has no pair", () => {
    const events = demoEvents.map((event) =>
      event.id === "evt_transfer_out_unpaired" &&
      event.type === "selfTransferOut"
        ? { ...event, pairingStatus: "dismissed" as const }
        : event,
    );

    renderDetail("evt_transfer_out_unpaired", events);

    expect(screen.queryByTestId("activity-unlink")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("activity-unlink-consequence"),
    ).not.toBeInTheDocument();
  });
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
    state.failing = false;

    renderDetail("evt_receipt_unknown");

    expect(
      screen.queryByTestId("activity-classify-error"),
    ).not.toBeInTheDocument();
  });
});

describe("LedgerEventDetail residue", () => {
  it("names the two sums and the fee a floored spend's figure holds", () => {
    const outflow = flooredOutflowEvent();

    renderDetail(outflow.id, [outflow], [], {
      spentSats: 100_000,
      ownSats: 104_500,
      feeSats: 500,
    });

    expect(screen.getByTestId("activity-detail-residue")).toHaveTextContent(
      "This figure is the 100,000 sats of rows this wallet spent. The wallet's own outputs of the same transaction sum to 104,500, more than those rows, and the transaction's fee is 500 sats.",
    );
  });

  it("renders no residue line for a row the sheet was given none for", () => {
    renderDetail("evt_transfer_out_paired");

    expect(
      screen.queryByTestId("activity-detail-residue"),
    ).not.toBeInTheDocument();
  });
});

describe("LedgerEventDetail grouping panel", () => {
  it("names the excess and disables the save on a refused movement", () => {
    const { events, outflow } = makeExcessPair();

    renderDetail(outflow.id, events);
    selectEveryCandidate();

    expect(screen.getByTestId("activity-group-excess")).toHaveTextContent(
      "The inflows exceed the outflows' net by 1,000 sats.",
    );
    expect(screen.getByTestId("activity-group-confirm")).toBeDisabled();
  });

  it("names the excess and disables the link on a refused pair", async () => {
    const { events, outflow } = makeExcessPair();

    renderDetail(outflow.id, events);
    fireEvent.click(screen.getByTestId("activity-link-candidate"));
    fireEvent.click(await screen.findByRole("option"));

    expect(screen.getByTestId("activity-link-excess")).toHaveTextContent(
      "This link would create 1,000 sats: the inflow exceeds the outflow's net.",
    );
    expect(screen.getByTestId("activity-link-confirm")).toBeDisabled();
  });

  it("reports the accepted shortfall as the sats that reached no recorded destination", () => {
    const movement = makeShortfallMovement();
    const outflow = onlyOutflow(movement);

    renderDetail(outflow.id, movement.events);
    selectEveryCandidate();

    expect(screen.getByTestId("activity-group-sums")).toHaveTextContent(
      "Outflows 297,000 sats · Inflows 290,000 sats",
    );
    expect(screen.getByTestId("activity-group-residual")).toHaveTextContent(
      "The movement leaves 7,000 sats unplaced: they left the wallet and reached no destination the log records.",
    );
    expect(
      screen.queryByTestId("activity-group-excess"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("activity-group-confirm")).toBeEnabled();
  });

  it("reports a saved movement's unplaced sats and its basis", () => {
    const movement = makeShortfallMovement();
    const outflow = onlyOutflow(movement);

    state.summary = {
      groupId: "grp_shortfall",
      outflowSats: 300_000,
      outflowNetSats: 297_000,
      inflowSats: 290_000,
      unplacedSats: 7_000,
      unplacedBasisMinor: 700,
    };

    renderDetail(outflow.id, movement.events, [shortfallGroup(movement)]);

    expect(screen.getByTestId("activity-ungroup")).toBeVisible();
    expect(screen.getByText("Unplaced")).toBeInTheDocument();
    expect(screen.getByText("7,000 sats")).toBeInTheDocument();
    expect(screen.getByText("€7.00")).toBeInTheDocument();
  });

  it("says the unplaced basis was not recorded when the draw did not back it", () => {
    const movement = makeShortfallMovement();
    const outflow = onlyOutflow(movement);

    state.summary = {
      groupId: "grp_shortfall",
      outflowSats: 300_000,
      outflowNetSats: 297_000,
      inflowSats: 290_000,
      unplacedSats: 7_000,
      unplacedBasisMinor: null,
    };

    renderDetail(outflow.id, movement.events, [shortfallGroup(movement)]);

    expect(screen.getByText("Not recorded")).toBeInTheDocument();
  });
});

describe("LedgerEventDetail entry actions", () => {
  it("writes nothing until the deletion is confirmed", () => {
    renderDetail("evt_buy_1");

    fireEvent.click(screen.getByTestId("activity-delete-open"));

    expect(screen.getByTestId("activity-delete-dialog")).toBeVisible();
    expect(state.deleteEvent).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Keep entry" }));

    expect(state.deleteEvent).not.toHaveBeenCalled();
  });

  it("deletes the entry the sheet was opened for", () => {
    renderDetail("evt_buy_1");

    fireEvent.click(screen.getByTestId("activity-delete-open"));
    fireEvent.click(screen.getByTestId("activity-delete-confirm"));

    expect(state.deleteEvent).toHaveBeenCalledWith("evt_buy_1");
  });

  it("moves the entry to the chosen stored account", async () => {
    renderDetail("evt_buy_1");

    fireEvent.click(screen.getByTestId("activity-reassign-select"));
    fireEvent.click(
      await screen.findByRole("option", { name: "Cold storage" }),
    );
    fireEvent.click(screen.getByTestId("activity-reassign-confirm"));

    expect(state.reassignEvent).toHaveBeenCalledWith({
      id: "evt_buy_1",
      sourceId: "src_cold",
    });
  });

  it("names the absence of another account when only one is stored", () => {
    renderDetail(
      "evt_buy_1",
      demoEvents,
      [],
      null,
      makeDemoSources().filter((source) => source.id === "src_strike"),
    );

    expect(
      screen.getByTestId("activity-reassign-no-targets"),
    ).toBeInTheDocument();
  });

  it("offers no reassignment while the stored accounts are unknown", () => {
    renderDetail("evt_buy_1", demoEvents, [], null, null);

    expect(
      screen.queryByTestId("activity-reassign-select"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("activity-delete-open")).toBeInTheDocument();
  });
});

describe("LedgerEventDetail text edit", () => {
  const noteRowOf = (): HTMLElement => {
    const row = screen.getByText("Note").parentElement;

    if (row === null) {
      throw new Error("the sheet must render a Note row");
    }

    return row;
  };

  it.each([
    "evt_buy_1",
    "evt_sale_1",
    "evt_transfer_out_paired",
    "evt_transfer_in_paired",
    "evt_receipt_unknown",
  ])("offers the edit control on the sheet of %s", (id) => {
    renderDetail(id);

    expect(screen.getByTestId("activity-edit-open")).toBeInTheDocument();
  });

  it("writes nothing while both drafts are typed", () => {
    state.failing = false;

    renderDetail("evt_buy_1");
    fireEvent.click(screen.getByTestId("activity-edit-open"));
    fireEvent.change(screen.getByLabelText("Note"), {
      target: { value: "rent" },
    });
    fireEvent.change(screen.getByLabelText("Counterparty"), {
      target: { value: "Ana" },
    });

    expect(state.editEvent).not.toHaveBeenCalled();
    expect(noteRowOf()).toHaveTextContent("Not provided");
  });

  it("saves both values from its two named inputs", () => {
    state.failing = false;

    renderDetail("evt_buy_1");
    fireEvent.click(screen.getByTestId("activity-edit-open"));
    fireEvent.change(screen.getByLabelText("Note"), {
      target: { value: " rent " },
    });
    fireEvent.change(screen.getByLabelText("Counterparty"), {
      target: { value: "Ana" },
    });
    fireEvent.click(screen.getByTestId("activity-edit-save"));

    expect(state.editEvent).toHaveBeenCalledWith({
      id: "evt_buy_1",
      note: " rent ",
      counterparty: "Ana",
    });
    expect(state.editEvent).toHaveBeenCalledTimes(1);
  });

  it("renders the refusal beside the save control and keeps the stored value", () => {
    state.failing = true;
    state.editEvent.mockImplementation(() => Promise.reject(new Error("nope")));

    renderDetail("evt_buy_1");
    fireEvent.click(screen.getByTestId("activity-edit-open"));
    fireEvent.change(screen.getByLabelText("Note"), {
      target: { value: "rent" },
    });
    fireEvent.click(screen.getByTestId("activity-edit-save"));

    expect(screen.getByTestId("activity-edit-error")).toHaveTextContent(
      "Couldn't save that change in this browser.",
    );
    expect(screen.getByTestId("activity-edit-save")).toBeInTheDocument();
    expect(noteRowOf()).toHaveTextContent("Not provided");
  });

  it("re-reads the note it re-renders with and pre-fills the panel from it", () => {
    const empty = demoEvents.map((event) =>
      event.id === "evt_buy_1" ? { ...event, note: null } : event,
    );
    const { rerender } = renderDetail("evt_buy_1", empty);

    expect(noteRowOf()).toHaveTextContent("Not provided");

    const written = empty.map((event) =>
      event.id === "evt_buy_1" ? { ...event, note: "rent" } : event,
    );
    rerender(detailTree("evt_buy_1", written));

    expect(noteRowOf()).toHaveTextContent("rent");

    fireEvent.click(screen.getByTestId("activity-edit-open"));

    expect(screen.getByLabelText("Note")).toHaveValue("rent");
  });
});

describe("LedgerEventDetail conversion and estimate inputs", () => {
  const JANUARY_1 = Date.UTC(2024, 0, 1);
  const JANUARY_10 = Date.UTC(2024, 0, 10);
  const JANUARY_20 = Date.UTC(2024, 0, 20);
  const FEBRUARY_29 = Date.UTC(2024, 1, 29);
  const DECEMBER_31 = Date.UTC(2023, 11, 31);

  const fx: FxSeries = {
    baseCurrency: "EUR",
    quoteCurrency: "USD",
    points: [
      { timestamp: JANUARY_1, rate: 1.1 },
      { timestamp: FEBRUARY_29, rate: 1.2 },
    ],
  };
  const eurPrices: PriceSeries = {
    currency: "EUR",
    points: [
      { timestamp: JANUARY_1, price: 50_000 },
      { timestamp: JANUARY_20, price: 54_450 },
    ],
  };

  const withEvent = (
    id: string,
    overrides: Partial<LedgerEvent>,
  ): LedgerEvent[] => {
    const base = demoEvents.find((event) => event.id === id) ?? demoEvents[0];

    if (base === undefined) {
      throw new Error("the demo fixture must carry an event");
    }

    return demoEvents.map((event) =>
      event.id === base.id
        ? ({ ...event, ...overrides, id: "evt_input" } as LedgerEvent)
        : event,
    );
  };

  it("names the recorded amount, FX rate and ECB date of a converted lot", () => {
    const events = withEvent("evt_buy_1", {
      settlementCurrency: "USD",
      amountMinor: 11_000,
      occurredAt: JANUARY_10,
    });

    renderDetail("evt_input", events, [], null, makeDemoSources(), {
      displayCurrency: "EUR",
      fx,
    });

    const converted = screen.getByTestId("activity-detail-converted");

    expect(converted).toHaveTextContent("$110.00");
    expect(converted).toHaveTextContent("1.1");
    expect(converted).toHaveTextContent("ECB Jan 1, 2024");
  });

  it("names no FX rate for a display-currency lot", () => {
    const events = withEvent("evt_buy_1", {
      settlementCurrency: "EUR",
      amountMinor: 11_000,
      occurredAt: JANUARY_10,
    });

    renderDetail("evt_input", events, [], null, makeDemoSources(), {
      displayCurrency: "EUR",
      fx,
    });

    expect(
      screen.queryByTestId("activity-detail-converted"),
    ).not.toBeInTheDocument();
  });

  it("names no fabricated FX rate when no rate is usable at or before the lot", () => {
    const events = withEvent("evt_buy_1", {
      settlementCurrency: "USD",
      amountMinor: 11_000,
      occurredAt: DECEMBER_31,
    });

    renderDetail("evt_input", events, [], null, makeDemoSources(), {
      displayCurrency: "EUR",
      fx,
    });

    expect(
      screen.queryByTestId("activity-detail-converted"),
    ).not.toBeInTheDocument();
  });

  it("names the sats, date, price and amount of a derived estimate", () => {
    const events = withEvent("evt_receipt_unknown", {
      settlementCurrency: "USD",
      amountMinor: null,
      sats: 200_000,
      occurredAt: JANUARY_20,
    });

    renderDetail("evt_input", events, [], null, makeDemoSources(), {
      displayCurrency: "EUR",
      prices: eurPrices,
      fx,
    });

    const estimated = screen.getByTestId("activity-detail-estimated");

    expect(estimated).toHaveTextContent("200,000 sats");
    expect(estimated).toHaveTextContent("January 20, 2024");
    expect(estimated).toHaveTextContent("€54,450.00");
    expect(estimated).toHaveTextContent("€108.90");
    expect(
      screen.queryByTestId("activity-detail-converted"),
    ).not.toBeInTheDocument();
  });

  it("names the price of a stored estimate only when it reproduces the stored amount", () => {
    const events = withEvent("evt_receipt_unknown", {
      amountMinor: 10_890,
      sats: 200_000,
      occurredAt: JANUARY_20,
      basisProvenance: "estimated",
    });

    const view = renderDetail(
      "evt_input",
      events,
      [],
      null,
      makeDemoSources(),
      { displayCurrency: "EUR", prices: eurPrices },
    );

    expect(screen.getByTestId("activity-detail-estimated")).toHaveTextContent(
      "€54,450.00",
    );
    expect(screen.getByTestId("activity-detail-estimated")).toHaveTextContent(
      "€108.90",
    );
    view.unmount();

    renderDetail("evt_input", events, [], null, makeDemoSources(), {
      displayCurrency: "EUR",
      prices: {
        currency: "EUR",
        points: [{ timestamp: JANUARY_1, price: 50_000 }],
      },
    });

    const estimated = screen.getByTestId("activity-detail-estimated");

    expect(estimated).toHaveTextContent("€108.90");
    expect(estimated).not.toHaveTextContent("BTC price used");
  });

  it("names the estimate of a pending transfer-in beside its missing basis", () => {
    const events = withEvent("evt_transfer_in_unpaired", {
      pairingStatus: "pending",
      pairedEventId: null,
      settlementCurrency: "USD",
      sats: 251_000,
      occurredAt: JANUARY_20,
    });

    renderDetail("evt_input", events, [], null, makeDemoSources(), {
      displayCurrency: "EUR",
      prices: eurPrices,
      fx,
    });

    const estimated = screen.getByTestId("activity-detail-estimated");

    expect(estimated).toHaveTextContent("251,000 sats");
    expect(estimated).toHaveTextContent("January 20, 2024");
    expect(estimated).toHaveTextContent("€54,450.00");
    expect(estimated).toHaveTextContent("€136.66");
    expect(screen.getByText("Basis").parentElement).toHaveTextContent(
      "Not provided",
    );
    expect(
      screen.queryByTestId("activity-detail-converted"),
    ).not.toBeInTheDocument();
  });

  it("names the estimate of every other unresolved inflow", () => {
    const cases = [
      { pairingStatus: "unpaired" as const, pairedEventId: null },
      { pairingStatus: "dismissed" as const, pairedEventId: null },
      { pairingStatus: "paired" as const, pairedEventId: "evt_missing_out" },
    ];

    for (const overrides of cases) {
      const events = withEvent("evt_transfer_in_unpaired", {
        ...overrides,
        settlementCurrency: "USD",
        sats: 200_000,
        occurredAt: JANUARY_20,
      });
      const view = renderDetail(
        "evt_input",
        events,
        [],
        null,
        makeDemoSources(),
        { displayCurrency: "EUR", prices: eurPrices },
      );

      const estimated = screen.getByTestId("activity-detail-estimated");

      expect(estimated).toHaveTextContent("€54,450.00");
      expect(estimated).toHaveTextContent("€108.90");
      view.unmount();
    }
  });

  it("names no estimate for a valid pair, a group member or an outflow", () => {
    const validPair = withEvent("evt_transfer_in_paired", {
      settlementCurrency: "USD",
      sats: 200_000,
      occurredAt: JANUARY_20,
    }).map((event) =>
      event.id === "evt_transfer_out_paired"
        ? { ...event, pairedEventId: "evt_input" }
        : event,
    );
    const validView = renderDetail(
      "evt_input",
      validPair,
      [],
      null,
      makeDemoSources(),
      { displayCurrency: "EUR", prices: eurPrices },
    );

    expect(
      screen.queryByTestId("activity-detail-estimated"),
    ).not.toBeInTheDocument();
    validView.unmount();

    const grouped = withEvent("evt_transfer_in_unpaired", {
      pairingStatus: "paired",
      pairedEventId: null,
      settlementCurrency: "USD",
      sats: 200_000,
      occurredAt: JANUARY_20,
    }).map((event) =>
      event.id === "evt_transfer_out_unpaired"
        ? {
            ...event,
            id: "evt_out_group",
            pairingStatus: "paired" as const,
            pairedEventId: null,
            sats: 250_000,
            occurredAt: JANUARY_20,
          }
        : event,
    );
    const groupView = renderDetail(
      "evt_input",
      grouped,
      [
        {
          id: "grp_input",
          createdAt: 1,
          updatedAt: 1,
          outflowEventIds: ["evt_out_group"],
          inflowEventIds: ["evt_input"],
          redecidedInflowIds: [],
        },
      ],
      null,
      makeDemoSources(),
      { displayCurrency: "EUR", prices: eurPrices },
    );

    expect(
      screen.queryByTestId("activity-detail-estimated"),
    ).not.toBeInTheDocument();
    groupView.unmount();

    const outflow = withEvent("evt_transfer_out_unpaired", {
      settlementCurrency: "USD",
      sats: 200_000,
      occurredAt: JANUARY_20,
    });

    renderDetail("evt_input", outflow, [], null, makeDemoSources(), {
      displayCurrency: "EUR",
      prices: eurPrices,
    });

    expect(
      screen.queryByTestId("activity-detail-estimated"),
    ).not.toBeInTheDocument();
  });

  it("names no estimate where no price reaches back to the receipt", () => {
    const events = withEvent("evt_transfer_in_unpaired", {
      pairingStatus: "pending",
      pairedEventId: null,
      settlementCurrency: "USD",
      sats: 200_000,
      occurredAt: DECEMBER_31,
    });
    const view = renderDetail(
      "evt_input",
      events,
      [],
      null,
      makeDemoSources(),
      { displayCurrency: "EUR", prices: eurPrices },
    );

    expect(
      screen.queryByTestId("activity-detail-estimated"),
    ).not.toBeInTheDocument();
    expect(screen.getByText("Basis").parentElement).toHaveTextContent(
      "Not provided",
    );
    view.unmount();

    renderDetail("evt_input", events, [], null, makeDemoSources(), {
      displayCurrency: "EUR",
    });

    expect(
      screen.queryByTestId("activity-detail-estimated"),
    ).not.toBeInTheDocument();
  });
});
