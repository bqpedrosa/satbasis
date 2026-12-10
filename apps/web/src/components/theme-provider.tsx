"use client";

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
} from "react";
import { THEME_STORAGE_KEY, type ThemePreference } from "@/lib";

type ThemeContextValue = {
  theme: ThemePreference;
  setTheme: (theme: string) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

const isThemePreference = (value: string | null): value is ThemePreference =>
  value === "system" || value === "light" || value === "dark";

const applyTheme = (theme: ThemePreference) => {
  const dark =
    theme === "dark" ||
    (theme === "system" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;

  root.classList.toggle("dark", dark);
  root.classList.toggle("light", !dark);
};

export const ThemeProvider = ({
  children,
}: Readonly<{ children: ReactNode }>) => {
  const [theme, setThemeState] = useState<ThemePreference>("system");

  useEffect(() => {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    const initial = isThemePreference(stored) ? stored : "system";

    setThemeState(initial);
    applyTheme(initial);
  }, []);

  useEffect(() => {
    if (theme !== "system") {
      return;
    }

    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => applyTheme("system");

    query.addEventListener("change", handleChange);

    return () => {
      query.removeEventListener("change", handleChange);
    };
  }, [theme]);

  const setTheme = (next: string) => {
    const value = isThemePreference(next) ? next : "system";

    setThemeState(value);
    applyTheme(value);

    try {
      localStorage.setItem(THEME_STORAGE_KEY, value);
    } catch {
      return;
    }
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextValue => {
  const value = useContext(ThemeContext);

  if (value === null) {
    throw new Error("useTheme must be used within ThemeProvider");
  }

  return value;
};
