export type StrikeKeyRepository = {
  saveStrikeKey: (sourceId: string, key: string) => Promise<void>;
  readStrikeKey: (sourceId: string) => Promise<string | null>;
  forgetStrikeKey: (sourceId: string) => Promise<void>;
  clear: () => Promise<void>;
};
