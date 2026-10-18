"use client";

import type { CsvImportReport } from "@zk-sats/core";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui";
import { DialogFooter } from "@/components/ui/dialog";
import { useSourceIntake } from "@/hooks";
import { useStrikeAccountSelection } from "../_lib/use-strike-account-selection";
import { CsvDropzone } from "./csv-dropzone";
import { ImportReport } from "./import-report";
import { SourceLabelField } from "./source-label-field";
import { StrikeAccountField } from "./strike-account-field";

type StrikeCsvFormProps = {
  onDone: () => void;
};

export const StrikeCsvForm = ({ onDone }: Readonly<StrikeCsvFormProps>) => {
  const t = useTranslations("Sources");
  const labelId = useId();
  const [label, setLabel] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [labelError, setLabelError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [reports, setReports] = useState<CsvImportReport[] | null>(null);
  const { submitStrikeCsv } = useSourceIntake();
  const { accounts, selectedId, account, isNewAccount, chooseAccount } =
    useStrikeAccountSelection();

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

    if (isNewAccount && label.trim() === "") {
      setLabelError(t("labelRequired"));
      return;
    }

    setIsPending(true);
    setLabelError(null);
    const submission = await submitStrikeCsv({
      account,
      files,
      label: label.trim(),
    });
    setIsPending(false);

    if (!submission.ok) {
      setLabelError(t("duplicateLabel", { label: submission.label }));
      return;
    }

    setReports(submission.reports);
  };

  if (reports !== null) {
    return (
      <div className="flex flex-col gap-4">
        <ImportReport reports={reports} />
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
      <StrikeAccountField
        accounts={accounts}
        selectedId={selectedId}
        onChange={chooseAccount}
      />
      {isNewAccount ? (
        <SourceLabelField
          id={labelId}
          value={label}
          error={labelError}
          onChange={setLabel}
        />
      ) : null}
      <CsvDropzone
        files={files}
        onAddFiles={handleAddFiles}
        onRemoveFile={(file) =>
          setFiles((current) =>
            current.filter((existing) => existing.name !== file.name),
          )
        }
      />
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
