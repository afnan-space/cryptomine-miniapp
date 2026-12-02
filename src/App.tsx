import { useEffect } from "react";
import HomePage from "./pages/HomePage";
import { LanguageProvider } from "./i18n/LanguageContext";
import { initTelegramWebApp } from "./telegram/useTelegram";

export default function App() {
  useEffect(() => {
    initTelegramWebApp();
  }, []);

  return (
    <LanguageProvider>
      <HomePage />
    </LanguageProvider>
  );
}
