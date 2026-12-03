import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export type AppLang = "ru" | "en";

const LANG_STORAGE_KEY = "zorqan_app_lang_v1";

interface TgCloudStorage {
  getItem?: (key: string, cb: (err: unknown, value?: string) => void) => void;
  setItem?: (key: string, value: string, cb?: (err: unknown) => void) => void;
}

function getTgCloudStorage(): TgCloudStorage | null {
  try {
    return (
      (window as unknown as { Telegram?: { WebApp?: { CloudStorage?: TgCloudStorage } } })
        .Telegram?.WebApp?.CloudStorage ?? null
    );
  } catch {
    return null;
  }
}

function readStoredLang(): AppLang {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === "en" || saved === "ru") return saved;
  } catch {
    // Ignore storage errors
  }
  return "ru";
}

function persistLang(next: AppLang): void {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, next);
  } catch {
    // Ignore storage quota errors
  }
  try {
    getTgCloudStorage()?.setItem?.(LANG_STORAGE_KEY, next);
  } catch {
    // Ignore Telegram CloudStorage errors
  }
}

interface LanguageContextValue {
  lang: AppLang;
  setLang: (lang: AppLang) => void;
  toggleLang: () => void;
  tr: (en: string, ru: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<AppLang>(() => readStoredLang());

  useEffect(() => {
    try {
      const savedLocal = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (savedLocal === "en" || savedLocal === "ru") return;
      getTgCloudStorage()?.getItem?.(LANG_STORAGE_KEY, (err, value) => {
        if (!err && (value === "en" || value === "ru")) {
          try {
            window.localStorage.setItem(LANG_STORAGE_KEY, value);
          } catch {}
          setLangState(value);
        }
      });
    } catch {
      // Ignore storage read errors
    }
  }, []);

  const setLang = useCallback((next: AppLang) => {
    persistLang(next);
    setLangState(next);
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next: AppLang = prev === "ru" ? "en" : "ru";
      persistLang(next);
      return next;
    });
  }, []);

  const tr = useCallback(
    (en: string, ru: string) => (lang === "ru" ? ru : en),
    [lang],
  );

  return (
    <LanguageContext.Provider value={{ lang, setLang, toggleLang, tr }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLang(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLang must be used within a LanguageProvider");
  }
  return ctx;
}
