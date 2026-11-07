import { vi } from "vitest";
import { ledgerRepository } from "@/lib/db";

export const failSecondFile = (): void => {
  const real = ledgerRepository.upsertEvents;
  let calls = 0;

  vi.spyOn(ledgerRepository, "upsertEvents").mockImplementation(
    async (events) => {
      calls += 1;

      if (calls === 2) {
        throw new Error("quota exceeded");
      }

      await real(events);
    },
  );
};

export const rejectsOnRead = (file: File): File => {
  vi.spyOn(file, "arrayBuffer").mockRejectedValueOnce(
    new Error("the chosen file can no longer be read"),
  );

  return file;
};
