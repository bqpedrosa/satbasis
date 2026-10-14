import { render, screen, waitFor } from "@testing-library/react";
import { makeDemoLedgerEvents } from "@zk-sats/core/fixtures";
import { beforeEach, describe, expect, it } from "vitest";
import { clearLocalData } from "@/lib";
import { ledgerRepository } from "@/lib/db";
import { LedgerStoreProvider } from "./ledger-store-provider";

beforeEach(async () => {
  window.localStorage.clear();
  await ledgerRepository.clear();
});

describe("LedgerStoreProvider", () => {
  it("seeds the demo fixtures before rendering children", async () => {
    render(
      <LedgerStoreProvider demo>
        <p>ready</p>
      </LedgerStoreProvider>,
    );

    expect(screen.queryByText("ready")).not.toBeInTheDocument();
    expect(await screen.findByText("ready")).toBeInTheDocument();
    expect(await ledgerRepository.listEvents()).toHaveLength(30);
  });

  it("renders children immediately outside demo mode without seeding", async () => {
    render(
      <LedgerStoreProvider demo={false}>
        <p>ready</p>
      </LedgerStoreProvider>,
    );

    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(await ledgerRepository.listEvents()).toEqual([]);
  });

  it("clears the ledger store when local data is deleted", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());

    render(
      <LedgerStoreProvider demo={false}>
        <p>ready</p>
      </LedgerStoreProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("ready")).toBeInTheDocument();
    });

    await clearLocalData();

    expect(await ledgerRepository.listEvents()).toEqual([]);
  });
});
