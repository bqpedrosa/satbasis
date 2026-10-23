"use client";

import type { CsvImportReport } from "@zk-sats/core";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { StorageWriteError } from "@/components/storage-write-error";
import { Alert, AlertDescription, Button } from "@/components/ui";
import { DialogFooter } from "@/components/ui/dialog";
import { useSourceIntake } from "@/hooks";
import type { WalletReceiptFailure } from "@/lib/wallet-receipts-batch";
import { useStrikeAccountSelection } from "../_lib/use-strike-account-selection";
import { CsvDropzone } from "./csv-dropzone";
import { ImportReport } from "./import-report";
import { StrikeAccountFields } from "./strike-account-fields";

type StrikeCsvFormProps = {
  onDone: () => void;
};

export const StrikeCsvForm = ({ onDone }: Readonly<StrikeCsvFormProps>) => {
  const t = useTranslations("Sources");
  const labelId = useId();
  const [label, setLabel] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [labelError, setLabelError] = useState<string | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [reports, setReports] = useState<CsvImportReport[] | null>(null);
  const [receiptFailures, setReceiptFailures] = useState<
    readonly WalletReceiptFailure[]
  >([]);
  const { submitStrikeCsv } = useSourceIntake();
  const selection = useStrikeAccountSelection();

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

    if (selection.isNewAccount && label.trim() === "") {
      setLabelError(t("labelRequired"));
      return;
    }

    setIsPending(true);
    setLabelError(null);
    setStorageError(false);
    const submission = await submitStrikeCsv({
      account: selection.account,
      files,
      label: label.trim(),
    });
    setIsPending(false);

    if (!submission.ok) {
      if (submission.reason === "duplicateLabel") {
        setLabelError(t("duplicateLabel", { label: submission.label }));
        return;
      }

      setStorageError(true);
      return;
    }

    setReports(submission.reports);
    setReceiptFailures(submission.receiptFailures);
  };

  if (reports !== null) {
    return (
      <div className="flex flex-col gap-4">
        <ImportReport reports={reports} />
        {receiptFailures.length === 0 ? null : (
          <Alert variant="destructive" data-testid="strike-csv-receipts-error">
            <AlertDescription>
              {t("strikeCsv.receiptsError", {
                count: receiptFailures.length,
                labels: receiptFailures
                  .map((failure) => failure.label)
                  .join(", "),
              })}
            </AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button type="button" data-testid="strike-csv-done" onClick={onDone}>
            {t("strikeCsv.done")}
          </Button>
        </DialogFooter>
      </div>
    );
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <StrikeAccountFields
        selection={selection}
        labelId={labelId}
        label={label}
        labelError={labelError}
        onLabelChange={setLabel}
      />
      <CsvDropzone
        files={files}
        onAddFiles={handleAddFiles}
        onRemoveFile={(file) =>
          setFiles((current) =>
            current.filter((existing) => existing.name !== file.name),
          )
        }
      />
      {storageError ? (
        <StorageWriteError testId="strike-csv-write-error" />
      ) : null}
      <DialogFooter>
        <Button
          type="submit"
          data-testid="strike-csv-submit"
          disabled={isPending || files.length === 0}
        >
          {isPending ? t("strikeCsv.importing") : t("strikeCsv.import")}
        </Button>
      </DialogFooter>
    </form>
  );
};
