import { Suspense, lazy, useEffect, useState } from "react";
import { LanguageProvider } from "./i18n/LanguageContext";
import { initTelegramWebApp, isMobileTelegramClient } from "./telegram/useTelegram";

const HomePage = lazy(() => import("./pages/HomePage"));
const MobileOnlyGate = lazy(() => import("./pages/MobileOnlyGate"));

export default function App() {
  const [allowed, setAllowed] = useState<boolean>(() => isMobileTelegramClient());

  useEffect(() => {
    initTelegramWebApp();
    setAllowed(isMobileTelegramClient());
  }, []);

  return (
    <LanguageProvider>
      <Suspense fallback={null}>
        {allowed ? <HomePage /> : <MobileOnlyGate />}
      </Suspense>
    </LanguageProvider>
  );
}
