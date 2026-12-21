import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatDate, formatSats } from "@/lib";
import { ledgerRepository } from "@/lib/db";
import { db } from "@/lib/db/client";
import messages from "../../../../../messages/en.json";
import { createQueryClient } from "../../../../test/query-wrapper";
import { DeletedEntriesCard } from "./deleted-entries-card";

const renderCard = () => {
  const queryClient = createQueryClient();

  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <QueryClientProvider client={queryClient}>
        <DeletedEntriesCard />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );

  return queryClient;
};

beforeEach(async () => {
  await ledgerRepository.clear();
});

describe("DeletedEntriesCard", () => {
  it("renders one read-only row per tombstone, most recent deletion first", async () => {
    await db["deleted-events"].bulkPut([
      {
        id: "evt_earlier",
        deletedAt: 1_700_000_100_000,
        occurredAt: 1_690_000_000_000,
        type: "acquisition",
        sats: 150_000,
        sourceLabel: "Strike",
        description: "Weekly buy",
      },
      {
        id: "evt_later",
        deletedAt: 1_700_000_900_000,
        occurredAt: 1_695_000_000_000,
        type: "disposal",
        sats: 90_000,
        sourceLabel: null,
        description: null,
      },
    ]);
    renderCard();

    const rows = await screen.findAllByTestId("deleted-entry-row");

    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(
      formatDate(1_700_000_900_000, "en", { dateStyle: "medium" }),
    );
    expect(rows[0]).toHaveTextContent(
      formatDate(1_695_000_000_000, "en", { dateStyle: "medium" }),
    );
    expect(rows[0]).toHaveTextContent("Disposal");
    expect(rows[0]).toHaveTextContent(`${formatSats(90_000, "en")} sats`);
    expect(rows[0]).toHaveTextContent("Not provided");
    expect(rows[1]).toHaveTextContent("Acquisition");
    expect(rows[1]).toHaveTextContent(`${formatSats(150_000, "en")} sats`);
    expect(rows[1]).toHaveTextContent("Strike");
    expect(rows[1]).toHaveTextContent("Weekly buy");
  });

  it("uses explicit fallbacks for legacy tombstones and never invents 0 sats", async () => {
    await db["deleted-events"].put({
      id: "evt_legacy",
      deletedAt: 1_700_000_100_000,
    });
    renderCard();

    const row = await screen.findByTestId("deleted-entry-row");

    expect(row).toHaveTextContent("Not recorded");
    expect(row).not.toHaveTextContent("0 sats");
    expect(row).toHaveTextContent("Not provided");
  });

  it("renders an explicit empty state when no tombstone is stored", async () => {
    renderCard();

    expect(
      await screen.findByTestId("settings-deleted-entries-empty"),
    ).toHaveTextContent("No deleted entries.");
    expect(screen.queryByTestId("deleted-entry-row")).not.toBeInTheDocument();
  });

  it("offers no restore or un-delete control and writes nothing", async () => {
    await db["deleted-events"].put({
      id: "evt_legacy",
      deletedAt: 1_700_000_100_000,
    });
    const put = vi.spyOn(db["deleted-events"], "put");
    const remove = vi.spyOn(db["deleted-events"], "delete");
    const clear = vi.spyOn(db["deleted-events"], "clear");
    renderCard();

    await screen.findByTestId("deleted-entry-row");

    const card = screen.getByTestId("settings-deleted-entries");

    expect(
      card.querySelectorAll("button, input, select, textarea"),
    ).toHaveLength(0);
    expect(put).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
    expect(await db["deleted-events"].count()).toBe(1);
  });
});
