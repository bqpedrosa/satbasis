import { registerLocalDataClearer } from "@/lib";
import { clearLedgerStore } from "./ledger-store";

registerLocalDataClearer(clearLedgerStore);
