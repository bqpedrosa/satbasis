"use client";

import {
  ACCOUNT_TYPES,
  type AccountType,
  type DescriptorValidation,
  type ScanFailureCode,
  type WalletScan,
} from "@satbasis/core";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { StorageWriteError } from "@/components/storage-write-error";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Textarea,
} from "@/components/ui";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogBody, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Progress,
  ProgressLabel,
  ProgressValue,
} from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSourceIntake } from "@/hooks";
import { getScanProgress, provesNoUsedAddresses } from "../_lib/sources";
import { IntakeForm } from "./intake-form";
import { SourceLabelField } from "./source-label-field";

type WalletDescriptorFormProps = {
  onDone: () => void;
};

const SCAN_CHAINS = ["external", "internal"] as const;

const isUnconfirmedPrefix = (
  validation: DescriptorValidation | null,
): boolean =>
  validation?.valid === false && validation.reason === "unconfirmedPrefix";

export const WalletDescriptorForm = ({
  onDone,
}: Readonly<WalletDescriptorFormProps>) => {
  const t = useTranslations("Sources");
  const descriptorId = useId();
  const labelId = useId();
  const accountTypeId = useId();
  const confirmId = useId();
  const [label, setLabel] = useState("");
  const [descriptor, setDescriptor] = useState("");
  const [accountType, setAccountType] = useState<AccountType>("nativeSegwit");
  const [confirmedPrefix, setConfirmedPrefix] = useState(false);
  const [labelError, setLabelError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<DescriptorValidation | null>(null);
  const [descriptorError, setDescriptorError] = useState<string | null>(null);
  const [scan, setScan] = useState<WalletScan | null>(null);
  const [failure, setFailure] = useState<ScanFailureCode | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [receiptsError, setReceiptsError] = useState(false);
  const { submitWalletDescriptor } = useSourceIntake();

  const accountTypeItems = ACCOUNT_TYPES.map((value) => ({
    value,
    label: t(`wallet.accountTypes.${value}`),
  }));

  const accountTypeLabel = t(`wallet.accountTypes.${accountType}`);

  const describeFailure = (
    validation: Extract<DescriptorValidation, { valid: false }>,
  ): string => {
    switch (validation.reason) {
      case "wrongNetwork":
        return t("wallet.wrongNetwork");
      case "checksumMismatch":
        return t("wallet.checksumMismatch");
      case "notAccountLevel":
        return t("wallet.notAccountLevel");
      case "unsupportedAccountType":
        return t("wallet.unsupportedAccountType", {
          accountType: accountTypeLabel,
        });
      case "prefixMismatch":
        return validation.detectedPrefix === null
          ? t("wallet.malformed")
          : t("wallet.prefixMismatch", {
              prefix: validation.detectedPrefix,
              accountType: accountTypeLabel,
            });
      case "unconfirmedPrefix":
      case "malformed":
        return t("wallet.malformed");
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (label.trim() === "") {
      setLabelError(t("labelRequired"));
      return;
    }

    setIsPending(true);
    setLabelError(null);
    setInvalid(null);
    setDescriptorError(null);
    setScan(null);
    setFailure(null);
    setStorageError(false);
    setReceiptsError(false);

    const submission = await submitWalletDescriptor({
      descriptor,
      label: label.trim(),
      accountType,
      confirmedPrefix,
      onProgress: setScan,
    });

    setIsPending(false);

    if (!submission.ok) {
      if (submission.reason === "duplicateLabel") {
        setScan(null);
        setLabelError(t("duplicateLabel", { label: submission.label }));
        return;
      }

      if (submission.reason === "duplicateDescriptor") {
        setScan(null);
        setDescriptorError(
          t("duplicateDescriptor", { label: submission.label }),
        );
        return;
      }

      if (submission.reason === "storage") {
        setScan(null);
        setStorageError(true);
        return;
      }

      if (submission.reason === "ledger") {
        setDescriptor("");
        setReceiptsError(true);
        setScan(submission.scan);
        return;
      }

      if (submission.reason === "scanFailed") {
        setDescriptor("");
        setFailure(submission.code);
        setScan(submission.scan);
        return;
      }

      setInvalid(submission.validation);
      return;
    }

    setDescriptor("");
    setScan(submission.scan);
  };

  if (scan !== null) {
    const progress = getScanProgress(scan);
    const stopped = SCAN_CHAINS.some(
      (chain) => scan.chains[chain].boundaryState === "inconclusive",
    );

    if (failure !== null) {
      return (
        <div
          data-testid="wallet-scan"
          className="flex min-h-0 flex-1 flex-col gap-4"
        >
          <DialogBody className="flex flex-col gap-4">
            <Alert variant="destructive" data-testid="wallet-scan-failed">
              <AlertTitle>{t("wallet.scanFailedTitle")}</AlertTitle>
              <AlertDescription>
                {t(`wallet.failure.${failure}`)}
              </AlertDescription>
            </Alert>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              data-testid="wallet-scan-failed-button"
              onClick={onDone}
            >
              {t("wallet.done")}
            </Button>
          </DialogFooter>
        </div>
      );
    }

    return (
      <div
        data-testid="wallet-scan"
        className="flex min-h-0 flex-1 flex-col gap-4"
      >
        <DialogBody className="flex flex-col gap-4">
          {isPending ? (
            <Progress value={progress.percent} data-testid="wallet-progress">
              <ProgressLabel>{t("wallet.scanning")}</ProgressLabel>
              <ProgressValue>
                {() =>
                  t("wallet.progress", {
                    scanned: progress.scanned,
                    total: progress.total,
                  })
                }
              </ProgressValue>
            </Progress>
          ) : (
            <div data-testid="wallet-results" className="flex flex-col gap-3">
              <p className="text-sm font-medium">{t("wallet.resultsTitle")}</p>
              <p data-testid="wallet-scan-done" className="text-sm">
                {stopped
                  ? t("wallet.scanStopped")
                  : `${t("wallet.scanDone")} · ${t("wallet.utxos", {
                      count: scan.utxoCount,
                    })}`}
              </p>
              {provesNoUsedAddresses(scan) ? (
                <Alert variant="destructive" data-testid="wallet-empty-scan">
                  <AlertDescription>{t("wallet.emptyScan")}</AlertDescription>
                </Alert>
              ) : null}
              {receiptsError ? (
                <Alert
                  variant="destructive"
                  data-testid="wallet-receipts-error"
                >
                  <AlertDescription>
                    {t("wallet.receiptsError")}
                  </AlertDescription>
                </Alert>
              ) : null}
              <dl className="flex flex-col gap-2">
                {SCAN_CHAINS.map((chain) => {
                  const entry = scan.chains[chain];

                  return (
                    <div
                      key={chain}
                      data-testid={`wallet-chain-${chain}`}
                      className="flex flex-col rounded-lg border px-2.5 py-2 text-sm"
                    >
                      <dt className="font-medium">
                        {t(`wallet.chains.${chain}`)}
                      </dt>
                      <dd className="text-muted-foreground">
                        {t("wallet.scanned", {
                          count: entry.scannedAddresses,
                        })}{" "}
                        · {t("wallet.used", { count: entry.usedAddresses })}
                      </dd>
                      {entry.boundaryState === null ? null : (
                        <dd
                          data-testid={`wallet-boundary-${chain}`}
                          className={
                            entry.boundaryState === "limitReachedBoundaryUsed"
                              ? "text-destructive"
                              : "text-muted-foreground"
                          }
                        >
                          {t(`wallet.boundaryStates.${entry.boundaryState}`, {
                            gapLimit: entry.gapLimit,
                          })}
                        </dd>
                      )}
                    </div>
                  );
                })}
              </dl>
            </div>
          )}
        </DialogBody>
        {isPending ? null : (
          <DialogFooter>
            <Button
              type="button"
              data-testid="wallet-scan-done-button"
              onClick={onDone}
            >
              {t("wallet.done")}
            </Button>
          </DialogFooter>
        )}
      </div>
    );
  }

  const failureMessage =
    descriptorError ??
    (invalid?.valid !== false || isUnconfirmedPrefix(invalid)
      ? null
      : describeFailure(invalid));

  return (
    <IntakeForm
      onSubmit={handleSubmit}
      footer={
        <DialogFooter>
          <Button
            type="submit"
            data-testid="wallet-descriptor-submit"
            disabled={isPending}
          >
            {t("wallet.submit")}
          </Button>
        </DialogFooter>
      }
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor={accountTypeId}>{t("wallet.accountTypeField")}</Label>
        <Select
          items={accountTypeItems}
          value={accountType}
          onValueChange={(next) => {
            setAccountType(next as AccountType);
            setConfirmedPrefix(false);
            setInvalid(null);
          }}
        >
          <SelectTrigger id={accountTypeId} data-testid="wallet-account-type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {accountTypeItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <SourceLabelField
        id={labelId}
        value={label}
        error={labelError}
        onChange={setLabel}
      />
      <div className="flex flex-col gap-2">
        <Label htmlFor={descriptorId}>{t("wallet.field")}</Label>
        <Textarea
          id={descriptorId}
          value={descriptor}
          placeholder={t("wallet.placeholder")}
          className="wrap-anywhere"
          spellCheck={false}
          autoComplete="off"
          aria-invalid={failureMessage !== null}
          data-testid="wallet-descriptor-input"
          onChange={(event) => {
            setDescriptor(event.target.value);
            setInvalid(null);
            setDescriptorError(null);
          }}
        />
        {failureMessage === null ? null : (
          <p
            role="alert"
            data-testid="wallet-descriptor-error"
            className="text-xs text-destructive"
          >
            {failureMessage}
          </p>
        )}
      </div>
      {isUnconfirmedPrefix(invalid) ? (
        <Alert data-testid="wallet-prefix-notice">
          <AlertTitle>
            {t("wallet.unconfirmedTitle", { accountType: accountTypeLabel })}
          </AlertTitle>
          <AlertDescription>
            <p>
              {t("wallet.unconfirmedBody", { accountType: accountTypeLabel })}
            </p>
            <div className="mt-2 flex items-start gap-2">
              <Checkbox
                id={confirmId}
                checked={confirmedPrefix}
                data-testid="wallet-prefix-confirm"
                onCheckedChange={(checked) => setConfirmedPrefix(checked)}
              />
              <Label htmlFor={confirmId} className="text-sm font-normal">
                {t("wallet.unconfirmedField", {
                  accountType: accountTypeLabel,
                })}
              </Label>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}
      <Alert>
        <AlertDescription>{t("wallet.security")}</AlertDescription>
      </Alert>
      {storageError ? (
        <StorageWriteError testId="wallet-descriptor-write-error" />
      ) : null}
    </IntakeForm>
  );
};
