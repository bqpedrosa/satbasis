"use client";

import type { useAccountSelection } from "../_lib/use-account-selection";
import { AccountField } from "./account-field";
import { SourceLabelField } from "./source-label-field";

type AccountSelection = ReturnType<typeof useAccountSelection>;

type AccountFieldsProps = {
  selection: AccountSelection;
  testId: string;
  labelId: string;
  label: string;
  labelError: string | null;
  onLabelChange: (value: string) => void;
};

export const AccountFields = ({
  selection,
  testId,
  labelId,
  label,
  labelError,
  onLabelChange,
}: Readonly<AccountFieldsProps>) => (
  <>
    <AccountField
      accounts={selection.accounts}
      selectedId={selection.selectedId}
      testId={testId}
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
