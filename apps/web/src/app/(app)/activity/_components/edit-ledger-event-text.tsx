"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { StorageWriteError } from "@/components/storage-write-error";
import { Button, Input } from "@/components/ui";

type EditLedgerEventTextValues = {
  note: string | null;
  counterparty: string | null;
};

type EditLedgerEventTextProps = {
  note: string | null;
  counterparty: string | null;
  onSave: (values: EditLedgerEventTextValues) => Promise<unknown>;
  isPending: boolean;
  isError: boolean;
};
export const EditLedgerEventText = ({
  note,
  counterparty,
  onSave,
  isPending,
  isError,
}: Readonly<EditLedgerEventTextProps>) => {
  const t = useTranslations("Activity");
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const [draftNote, setDraftNote] = useState(note ?? "");
  const [draftCounterparty, setDraftCounterparty] = useState(
    counterparty ?? "",
  );

  useEffect(() => {
    if (open) {
      panelRef.current?.closest<HTMLElement>('[role="dialog"]')?.focus();
    }
  }, [open]);

  const handleOpen = (): void => {
    setDraftNote(note ?? "");
    setDraftCounterparty(counterparty ?? "");
    setOpen(true);
  };

  const handleSave = (): void => {
    void onSave({
      note: draftNote,
      counterparty: draftCounterparty,
    }).then(
      () => setOpen(false),
      () => undefined,
    );
  };

  if (!open) {
    return (
      <Button
        variant="outline"
        size="sm"
        data-testid="activity-edit-open"
        onClick={handleOpen}
      >
        {t("edit.open")}
      </Button>
    );
  }

  return (
    <div ref={panelRef} className="flex flex-col gap-2">
      <Input
        aria-label={t("detail.note")}
        placeholder={t("detail.note")}
        value={draftNote}
        data-testid="activity-edit-note"
        onChange={(change) => setDraftNote(change.target.value)}
      />
      <Input
        aria-label={t("detail.counterparty")}
        placeholder={t("detail.counterparty")}
        value={draftCounterparty}
        data-testid="activity-edit-counterparty"
        onChange={(change) => setDraftCounterparty(change.target.value)}
      />
      <div className="flex gap-2">
        <Button
          size="sm"
          data-testid="activity-edit-save"
          disabled={isPending}
          onClick={handleSave}
        >
          {t("edit.save")}
        </Button>
        <Button
          size="sm"
          variant="outline"
          data-testid="activity-edit-cancel"
          disabled={isPending}
          onClick={() => setOpen(false)}
        >
          {t("edit.cancel")}
        </Button>
      </div>
      {isError ? <StorageWriteError testId="activity-edit-error" /> : null}
    </div>
  );
};
