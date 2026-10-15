import type { Source } from "../contract";

export type SourceRepository = {
  listSources: () => Promise<readonly Source[]>;
  upsertSources: (sources: readonly Source[]) => Promise<void>;
  saveWalletSource: (input: {
    source: Source;
    descriptor: string;
  }) => Promise<void>;
  removeSource: (id: string) => Promise<void>;
  clear: () => Promise<void>;
};
