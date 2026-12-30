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
import { Disclosure } from "@/components/disclosure";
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
  const accountTypeHelperId = useId();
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
    label: `${t(`wallet.accountTypes.${value}`)} · ${t(`wallet.accountTypePrefixes.${value}`)}`,
  }));

  const accountTypeLabel = t(`wallet.accountTypes.${accountType}`);
  const accountTypePrefix = t(`wallet.accountTypePrefixes.${accountType}`);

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
      <fieldset
        aria-describedby={accountTypeHelperId}
        data-testid="wallet-account-type-group"
        className="flex min-w-0 flex-col gap-2"
      >
        <legend className="mb-2 text-sm font-medium">
          {t("wallet.accountTypeField")}
        </legend>
        <div className="flex min-w-0 flex-col gap-2">
          {accountTypeItems.map((item) => {
            const radioId = `${accountTypeId}-${item.value}`;

            return (
              <label
                key={item.value}
                htmlFor={radioId}
                className="flex min-w-0 cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm has-checked:border-foreground has-checked:bg-muted/50"
              >
                <input
                  id={radioId}
                  type="radio"
                  name="accountType"
                  value={item.value}
                  checked={accountType === item.value}
                  data-testid={`wallet-account-type-${item.value}`}
                  onChange={() => {
                    setAccountType(item.value);
                    setConfirmedPrefix(false);
                    setInvalid(null);
                  }}
                  className="mt-0.5 size-4 shrink-0 accent-foreground"
                />
                <span className="min-w-0 wrap-anywhere">{item.label}</span>
              </label>
            );
          })}
        </div>
        <p
          id={accountTypeHelperId}
          data-testid="wallet-account-type-helper"
          className="text-xs text-muted-foreground"
        >
          {t("wallet.accountTypeHelper")}
        </p>
      </fieldset>
      <p
        data-testid="wallet-account-type-prefix"
        className="text-xs text-muted-foreground"
      >
        {t("wallet.accountTypePrefixLine", {
          accountType: accountTypeLabel,
          prefix: accountTypePrefix,
        })}
      </p>
      <Disclosure
        label={t("wallet.accountTypeReferenceLabel")}
        testIdPrefix="wallet-account-type-reference"
      >
        <table className="w-full table-fixed border-collapse text-left text-xs">
          <thead>
            <tr className="border-b">
              <th scope="col" className="w-1/4 px-2 py-1.5 font-medium">
                {t("wallet.accountTypeReferenceColumns.prefix")}
              </th>
              <th scope="col" className="w-1/3 px-2 py-1.5 font-medium">
                {t("wallet.accountTypeReferenceColumns.accountType")}
              </th>
              <th scope="col" className="px-2 py-1.5 font-medium">
                {t("wallet.accountTypeReferenceColumns.ledgerLive")}
              </th>
            </tr>
          </thead>
          <tbody>
            {ACCOUNT_TYPES.map((value) => (
              <tr key={value} className="border-t">
                <td className="wrap-anywhere px-2 py-1.5">
                  {t(`wallet.accountTypePrefixes.${value}`)}
                </td>
                <td className="wrap-anywhere px-2 py-1.5">
                  {t(`wallet.accountTypeReferenceTypes.${value}`)}
                </td>
                <td className="wrap-anywhere px-2 py-1.5">
                  {t(`wallet.accountTypeReferenceLedgerLive.${value}`)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p
          data-testid="wallet-account-type-reference-note"
          className="text-xs text-muted-foreground"
        >
          {t("wallet.accountTypeReferenceNote")}
        </p>
      </Disclosure>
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
