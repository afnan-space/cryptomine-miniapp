import { useState } from "react";
import AutoVideo from "./AutoVideo";
import caveBackground from "../assets/cave-background.webp";
import caveLoop from "../assets/cave-background-loop.webm";

/**
 * Full-screen looping cave environment fixed behind the page.
 * Renders the static cave WebP immediately at high priority so there is zero
 * black delay in Telegram WebView, then smoothly fades in the looping WebM.
 */
export default function SceneBackground() {
  const [videoReady, setVideoReady] = useState(false);

  return (
    <div className="fixed inset-0 -z-10 overflow-hidden bg-navy-950" aria-hidden>
      <img
        src={caveBackground}
        alt=""
        fetchPriority="high"
        decoding="sync"
        className="absolute inset-0 h-full w-full origin-top scale-[1.16] -translate-y-[12%] object-cover"
      />
      <AutoVideo
        src={caveLoop}
        poster={caveBackground}
        onReady={() => setVideoReady(true)}
        className={`h-full w-full origin-top scale-[1.16] -translate-y-[12%] object-cover transition-opacity duration-300 ${
          videoReady ? "opacity-100" : "opacity-0"
        }`}
      />
      <div className="absolute inset-x-0 top-0 h-[30%] bg-gradient-to-b from-navy-950/40 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-[52%] bg-gradient-to-t from-navy-950 via-navy-950/80 to-transparent" />
    </div>
  );
}
