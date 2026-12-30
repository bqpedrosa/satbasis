"use client";

import { useTranslations } from "next-intl";
import { Disclosure } from "@/components/disclosure";
import { BackupCard } from "./backup-card";
import { DeleteDataCard } from "./delete-data-card";
import { DeletedEntriesCard } from "./deleted-entries-card";
import { DeploymentCard } from "./deployment-card";
import { PreferencesCard } from "./preferences-card";
import { PrivacyCard } from "./privacy-card";
import { StrikeKeyCard } from "./strike-key-card";

export const SettingsScreen = () => {
  const t = useTranslations("Settings.advanced");

  return (
    <div className="flex flex-col gap-6">
      <PreferencesCard />
      <BackupCard />
      <StrikeKeyCard />
      <PrivacyCard />
      <DeleteDataCard />
      <Disclosure label={t("title")} testIdPrefix="settings-advanced">
        <DeploymentCard />
        <DeletedEntriesCard />
      </Disclosure>
    </div>
  );
};
