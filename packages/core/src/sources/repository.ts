import type { ScriptType, Source } from "../contract";

export type WalletDescriptorRecord = {
  sourceId: string;
  descriptor: string;
  createdAt: number;
  scriptType?: ScriptType;
};

export type SourceRepository = {
  listSources: () => Promise<readonly Source[]>;
  listWalletDescriptors: () => Promise<readonly WalletDescriptorRecord[]>;
  upsertSources: (sources: readonly Source[]) => Promise<void>;
  saveWalletSource: (input: {
    source: Source;
    descriptor: string;
    scriptType?: ScriptType;
  }) => Promise<void>;
  recordDelivery: (sourceId: string, at: number) => Promise<void>;
  removeSource: (id: string) => Promise<void>;
  clear: () => Promise<void>;
};
