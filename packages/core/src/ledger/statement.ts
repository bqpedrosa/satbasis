import { z } from "zod";
import { csvImportUnrecognisedRowSchema } from "../contract";

export const STATEMENT_FORMATS = ["strike", "coinbase"] as const;

export type StatementFormat = (typeof STATEMENT_FORMATS)[number];

const statementFormatSchema = z.enum(STATEMENT_FORMATS);

const statementPeriodShapeSchema = z.object({
  from: z.number().int(),
  to: z.number().int(),
});

export type StatementPeriod = z.infer<typeof statementPeriodShapeSchema>;

const statementPeriodSchema = statementPeriodShapeSchema.refine(
  (period) => period.from <= period.to,
  { message: "a statement period ends before it starts" },
);

export const statementRecordSchema = z.object({
  sourceId: z.string().min(1),
  fileName: z.string().min(1),
  format: statementFormatSchema,
  importedAt: z.number().int(),
  period: statementPeriodSchema.nullable(),
  unrecognisedRows: z.array(csvImportUnrecognisedRowSchema),
});

export type StatementRecord = z.infer<typeof statementRecordSchema>;

export type StatementKey = [string, string];
