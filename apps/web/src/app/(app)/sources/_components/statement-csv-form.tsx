"use client";

import type { CsvImportReport, Source } from "@satbasis/core";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { StorageWriteError } from "@/components/storage-write-error";
import { Alert, AlertDescription, Button } from "@/components/ui";
import { DialogBody, DialogFooter } from "@/components/ui/dialog";
import type { CsvStatementSubmission } from "@/hooks";
import type { WalletReceiptFailure } from "@/lib/wallet-receipts-batch";
import { useAccountSelection } from "../_lib/use-account-selection";
import { AccountFields } from "./account-fields";
import { CsvDropzone } from "./csv-dropzone";
import { ImportReport } from "./import-report";
import { IntakeForm } from "./intake-form";

type CsvStatementIntake = "strikeCsv" | "coinbaseCsv";

const INTAKE_PRESETS = {
  strikeCsv: {
    kind: "strike",
    accountTestId: "strike-account-select",
    testIdPrefix: "strike-csv",
  },
  coinbaseCsv: {
    kind: "coinbase",
    accountTestId: "coinbase-account-select",
    testIdPrefix: "coinbase-csv",
  },
} as const;

type StatementCsvFormProps = {
  intake: CsvStatementIntake;
  submit: (input: {
    files: readonly File[];
    account: Source | null;
    label: string;
  }) => Promise<CsvStatementSubmission>;
  onDone?: () => void;
  boundAccount?: Source;
};

export const StatementCsvForm = ({
  intake,
  submit,
  onDone,
  boundAccount,
}: Readonly<StatementCsvFormProps>) => {
  const t = useTranslations("Sources");
  const labelId = useId();
  const [label, setLabel] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [labelError, setLabelError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [reports, setReports] = useState<CsvImportReport[] | null>(null);
  const [partial, setPartial] = useState<{
    label: string;
    notImported: string[];
  } | null>(null);
  const [receiptFailures, setReceiptFailures] = useState<
    readonly WalletReceiptFailure[]
  >([]);
  const preset = INTAKE_PRESETS[intake];
  const selection = useAccountSelection(preset.kind);

  const handleAddFiles = (added: File[]) => {
    setFiles((current) => [
      ...current,
      ...added.filter(
        (file) => !current.some((existing) => existing.name === file.name),
      ),
    ]);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (
      boundAccount === undefined &&
      selection.isNewAccount &&
      label.trim() === ""
    ) {
      setLabelError(t("labelRequired"));
      return;
    }

    setIsPending(true);
    setLabelError(null);
    setStorageError(false);
    setPartial(null);
    const submission = await submit({
      account: boundAccount ?? selection.account,
      files,
      label: boundAccount === undefined ? label.trim() : boundAccount.label,
    });
    setIsPending(false);

    if (!submission.ok) {
      if (submission.reason === "duplicateLabel") {
        setLabelError(t("duplicateLabel", { label: submission.label }));
        return;
      }

      if (submission.reason === "partial") {
        setReports(submission.reports);
        setPartial({
          label: submission.source.label,
          notImported: submission.notImported,
        });
        return;
      }

      setStorageError(true);
      return;
    }

    setReports(submission.reports);
    setReceiptFailures(submission.receiptFailures);
  };

  const handleDone = () => {
    if (boundAccount === undefined && onDone !== undefined) {
      onDone();
      return;
    }

    setReports(null);
    setPartial(null);
    setReceiptFailures([]);
    setFiles([]);
    setStorageError(false);
  };

  if (reports !== null) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-4">
        <DialogBody className="flex flex-col gap-4">
          <ImportReport reports={reports} />
          {partial === null ? null : (
            <Alert
              variant="destructive"
              data-testid={`${preset.testIdPrefix}-partial-error`}
            >
              <AlertDescription>
                {t(`${intake}.partial`, {
                  label: partial.label,
                  landed: reports.map((report) => report.fileName).join(", "),
                  missingCount: partial.notImported.length,
                  missing: partial.notImported.join(", "),
                })}
              </AlertDescription>
            </Alert>
          )}
          {receiptFailures.length === 0 ? null : (
            <Alert
              variant="destructive"
              data-testid={`${preset.testIdPrefix}-receipts-error`}
            >
              <AlertDescription>
                {t(`${intake}.receiptsError`, {
                  count: receiptFailures.length,
                  labels: receiptFailures
                    .map((failure) => failure.label)
                    .join(", "),
                })}
              </AlertDescription>
            </Alert>
          )}
        </DialogBody>
        <DialogFooter>
          <Button
            type="button"
            data-testid={`${preset.testIdPrefix}-done`}
            onClick={handleDone}
          >
            {t(`${intake}.done`)}
          </Button>
        </DialogFooter>
      </div>
    );
  }

  return (
    <IntakeForm
      onSubmit={handleSubmit}
      footer={
        <DialogFooter>
          <Button
            type="submit"
            data-testid={`${preset.testIdPrefix}-submit`}
            disabled={isPending || files.length === 0}
          >
            {isPending ? t(`${intake}.importing`) : t(`${intake}.import`)}
          </Button>
        </DialogFooter>
      }
    >
      {boundAccount === undefined ? (
        <AccountFields
          selection={selection}
          testId={preset.accountTestId}
          labelId={labelId}
          label={label}
          labelError={labelError}
          onLabelChange={setLabel}
        />
      ) : null}
      <CsvDropzone
        copyPrefix={intake}
        files={files}
        onAddFiles={handleAddFiles}
        onRemoveFile={(file) =>
          setFiles((current) =>
            current.filter((existing) => existing.name !== file.name),
          )
        }
      />
      {storageError ? (
        <StorageWriteError testId={`${preset.testIdPrefix}-write-error`} />
      ) : null}
    </IntakeForm>
  );
};
