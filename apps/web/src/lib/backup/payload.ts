import {
  deletedEventSchema,
  ledgerEventSchema,
  SCRIPT_TYPES,
  SUPPORTED_CURRENCIES,
  sourceSchema,
  statementRecordSchema,
  strikeCsvDepositSchema,
  transferGroupSchema,
} from "@satbasis/core";
import { z } from "zod";
import { STORED_SOURCE_KINDS, toSourceKind } from "@/lib/db";

const backupSourceSchema = sourceSchema
  .omit({ kind: true })
  .extend({
    kind: z.enum(STORED_SOURCE_KINDS),
    descriptor: z.string().optional(),
    scriptType: z.enum(SCRIPT_TYPES).optional(),
  })
  .transform((source) => ({ ...source, kind: toSourceKind(source.kind) }));

const backupStrikeKeySchema = z.object({
  sourceId: z.string().min(1),
  key: z.string().min(1),
});

const backupPreferencesSchema = z.object({
  currency: z.enum(SUPPORTED_CURRENCIES),
  lastBackupAt: z.number().int().nullable(),
});

export const backupPayloadSchema = z.object({
  events: z.array(ledgerEventSchema),
  deposits: z.array(strikeCsvDepositSchema),
  sources: z.array(backupSourceSchema),
  strikeKeys: z.array(backupStrikeKeySchema),
  groups: z.array(transferGroupSchema).default([]),
  deletedEvents: z.array(deletedEventSchema).default([]),
  statements: z.array(statementRecordSchema).default([]),
  preferences: backupPreferencesSchema,
});

export type BackupStrikeKey = z.infer<typeof backupStrikeKeySchema>;

export type BackupPayload = z.infer<typeof backupPayloadSchema>;
