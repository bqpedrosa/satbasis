"use client";

import { useSyncExternalStore } from "react";
import { getPreferences, getServerPreferences, subscribe } from "@/lib";

export const usePreferences = () =>
  useSyncExternalStore(subscribe, getPreferences, getServerPreferences);
