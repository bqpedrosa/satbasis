"use client";

import { BackupCard } from "./backup-card";
import { DeleteDataCard } from "./delete-data-card";
import { DeletedEntriesCard } from "./deleted-entries-card";
import { DeploymentCard } from "./deployment-card";
import { PreferencesCard } from "./preferences-card";
import { StrikeKeyCard } from "./strike-key-card";
import { TrustStatement } from "./trust-statement";

export const SettingsScreen = () => (
  <div className="flex flex-col gap-6">
    <PreferencesCard />
    <div className="grid gap-6 lg:grid-cols-2">
      <DeploymentCard />
      <BackupCard />
    </div>
    <TrustStatement />
    <StrikeKeyCard />
    <DeletedEntriesCard />
    <DeleteDataCard />
  </div>
);
