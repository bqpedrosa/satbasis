"use client";

import type { Source } from "@satbasis/core";
import { useTranslations } from "next-intl";
import { type FormEvent, useId, useState } from "react";
import { StorageWriteError } from "@/components/storage-write-error";
import { Alert, AlertDescription, Button, Input } from "@/components/ui";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useSourceIntake } from "@/hooks";
import { useAccountSelection } from "../_lib/use-account-selection";
import { AccountFields } from "./account-fields";
import { IntakeForm } from "./intake-form";

type StrikeKeyFormProps = {
  onDone: () => void;
  boundAccount?: Source;
};

export const StrikeKeyForm = ({
  onDone,
  boundAccount,
}: Readonly<StrikeKeyFormProps>) => {
  const t = useTranslations("Sources");
  const apiKeyId = useId();
  const labelId = useId();
  const optInId = useId();
  const [label, setLabel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [optIn, setOptIn] = useState(false);
  const [errors, setErrors] = useState<{
    label: string | null;
    key: string | null;
  }>({ label: null, key: null });
  const [isPending, setIsPending] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [notStoredAccount, setNotStoredAccount] = useState<Source | null>(null);
  const { submitStrikeKey } = useSourceIntake();
  const selection = useAccountSelection("strike");

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (
      boundAccount === undefined &&
      selection.isNewAccount &&
      label.trim() === ""
    ) {
      setErrors({ label: t("labelRequired"), key: null });
      return;
    }

    setIsPending(true);
    setErrors({ label: null, key: null });
    setStorageError(false);
    setNotStoredAccount(null);
    const result = await submitStrikeKey({
      apiKey,
      account: boundAccount ?? selection.account,
      label: boundAccount === undefined ? label.trim() : boundAccount.label,
      optIn,
    });
    setIsPending(false);

    if (!result.ok) {
      if (result.reason === "duplicateLabel") {
        setErrors({
          label: t("duplicateLabel", { label: result.label }),
          key: null,
        });
        return;
      }

      if (result.reason === "storage") {
        setStorageError(true);
        return;
      }

      if (result.reason === "keyNotStored") {
        setNotStoredAccount(result.source);
        return;
      }

      setErrors({ label: null, key: t("strikeKey.rejected") });
      return;
    }

    setApiKey("");
    onDone();
  };

  return (
    <IntakeForm
      onSubmit={handleSubmit}
      footer={
        <DialogFooter>
          <Button
            type="submit"
            data-testid="strike-key-submit"
            disabled={isPending}
          >
            {t("strikeKey.submit")}
          </Button>
        </DialogFooter>
      }
    >
      {boundAccount === undefined ? (
        <AccountFields
          selection={selection}
          testId="strike-account-select"
          labelId={labelId}
          label={label}
          labelError={errors.label}
          onLabelChange={setLabel}
        />
      ) : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor={apiKeyId}>{t("strikeKey.field")}</Label>
        <Input
          id={apiKeyId}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={apiKey}
          aria-invalid={errors.key !== null}
          data-testid="strike-key-input"
          onChange={(event) => setApiKey(event.target.value)}
        />
        {errors.key === null ? null : (
          <p
            role="alert"
            data-testid="strike-key-error"
            className="text-xs text-destructive"
          >
            {errors.key}
          </p>
        )}
      </div>
      <div className="flex items-start gap-2">
        <Checkbox
          id={optInId}
          checked={optIn}
          data-testid="strike-key-opt-in"
          onCheckedChange={(checked) => setOptIn(checked)}
        />
        <Label htmlFor={optInId} className="text-sm font-normal">
          {t("strikeKey.optIn")}
        </Label>
      </div>
      <Alert>
        <AlertDescription>
          {optIn ? t("strikeKey.privacyStored") : t("strikeKey.privacy")}
        </AlertDescription>
      </Alert>
      {storageError ? (
        <StorageWriteError testId="strike-key-write-error" />
      ) : null}
      {notStoredAccount === null ? null : (
        <Alert variant="destructive" data-testid="strike-key-not-stored">
          <AlertDescription>
            {t("strikeKey.notStored", { label: notStoredAccount.label })}
          </AlertDescription>
        </Alert>
      )}
    </IntakeForm>
  );
};
