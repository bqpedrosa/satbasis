export type ThemePreference = "system" | "light" | "dark";

export const THEME_STORAGE_KEY = "theme";

export const THEME_BOOTSTRAP_SCRIPT =
  "try{var stored=localStorage.getItem('theme');var dark=stored==='dark'||(stored!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);var root=document.documentElement;root.classList.toggle('dark',dark);root.classList.toggle('light',!dark);}catch{}";
