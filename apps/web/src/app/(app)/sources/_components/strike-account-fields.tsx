"use client";

import type { useStrikeAccountSelection } from "../_lib/use-strike-account-selection";
import { SourceLabelField } from "./source-label-field";
import { StrikeAccountField } from "./strike-account-field";

type StrikeAccountSelection = ReturnType<typeof useStrikeAccountSelection>;

type StrikeAccountFieldsProps = {
  selection: StrikeAccountSelection;
  labelId: string;
  label: string;
  labelError: string | null;
  onLabelChange: (value: string) => void;
};

export const StrikeAccountFields = ({
  selection,
  labelId,
  label,
  labelError,
  onLabelChange,
}: Readonly<StrikeAccountFieldsProps>) => (
  <>
    <StrikeAccountField
      accounts={selection.accounts}
      selectedId={selection.selectedId}
      onChange={selection.chooseAccount}
    />
    {selection.isNewAccount ? (
      <SourceLabelField
        id={labelId}
        value={label}
        error={labelError}
        onChange={onLabelChange}
      />
    ) : null}
  </>
);
