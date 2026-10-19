import { render, screen, waitFor } from "@testing-library/react";
import { makeDemoLedgerEvents, makeDemoSources } from "@zk-sats/core/fixtures";
import { beforeEach, describe, expect, it } from "vitest";
import {
  clearLocalData,
  hasAskedForPersistence,
  noteStorageWrite,
} from "@/lib";
import { ledgerRepository, sourceRepository } from "@/lib/db";
import { LocalStoreProvider } from "./local-store-provider";

beforeEach(async () => {
  window.localStorage.clear();
  await ledgerRepository.clear();
  await sourceRepository.clear();
});

describe("LocalStoreProvider", () => {
  it("seeds the demo fixtures before rendering children", async () => {
    render(
      <LocalStoreProvider demo>
        <p>ready</p>
      </LocalStoreProvider>,
    );

    expect(screen.queryByText("ready")).not.toBeInTheDocument();
    expect(await screen.findByText("ready")).toBeInTheDocument();
    expect(await ledgerRepository.listEvents()).toHaveLength(30);
    expect(await sourceRepository.listSources()).toHaveLength(3);
  });

  it("renders children immediately outside demo mode without seeding", async () => {
    render(
      <LocalStoreProvider demo={false}>
        <p>ready</p>
      </LocalStoreProvider>,
    );

    expect(screen.getByText("ready")).toBeInTheDocument();
    expect(await ledgerRepository.listEvents()).toEqual([]);
    expect(await sourceRepository.listSources()).toEqual([]);
  });

  it("does not ask the browser to keep storage while seeding the demo", async () => {
    render(
      <LocalStoreProvider demo>
        <p>ready</p>
      </LocalStoreProvider>,
    );

    await screen.findByText("ready");

    expect(hasAskedForPersistence()).toBe(false);
  });

  it("clears the persistence request on delete-all so the next write asks", async () => {
    render(
      <LocalStoreProvider demo={false}>
        <p>ready</p>
      </LocalStoreProvider>,
    );

    await noteStorageWrite();
    expect(hasAskedForPersistence()).toBe(true);

    await clearLocalData();

    expect(hasAskedForPersistence()).toBe(false);
  });

  it("clears every local store when local data is deleted", async () => {
    await ledgerRepository.upsertEvents(makeDemoLedgerEvents());
    await sourceRepository.upsertSources(makeDemoSources());

    render(
      <LocalStoreProvider demo={false}>
        <p>ready</p>
      </LocalStoreProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("ready")).toBeInTheDocument();
    });

    await clearLocalData();

    expect(await ledgerRepository.listEvents()).toEqual([]);
    expect(await sourceRepository.listSources()).toEqual([]);
  });
});
