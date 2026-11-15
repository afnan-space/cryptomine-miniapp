import { useEffect } from "react";
import HomePage from "./pages/HomePage";
import { initTelegramWebApp } from "./telegram/useTelegram";

export default function App() {
  useEffect(() => {
    initTelegramWebApp();
  }, []);

  return <HomePage />;
}
