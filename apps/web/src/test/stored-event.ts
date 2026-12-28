import type { LedgerEvent } from "@satbasis/core";
import { listEvents } from "@/lib/db";

export const storedRow = async (id: string): Promise<LedgerEvent> => {
  const row = (await listEvents()).find((event) => event.id === id);
  if (row === undefined) {
    throw new Error(`no stored event with the id ${id}`);
  }
  return row;
};
