import { memo, useCallback, useState } from "react";
import AutoVideo from "./AutoVideo";
import caveBackground from "../assets/cave-background.webp";
import caveLoopMp4 from "../assets/cave-background-loop.mp4";
import caveLoopWebm from "../assets/cave-background-loop.webm";

/**
 * Full-screen looping cave environment fixed behind the Home page.
 * Memoized & GPU-composited with H.264 MP4 primary + WebM fallback for zero stalls in Telegram WebView.
 */
function SceneBackgroundInner({ visible = true }: { visible?: boolean }) {
  const [videoReady, setVideoReady] = useState(false);
  const handleReady = useCallback(() => setVideoReady(true), []);

  return (
    <div
      className={`fixed inset-0 -z-10 overflow-hidden bg-navy-950 transition-opacity duration-150 ${
        visible ? "opacity-100" : "pointer-events-none opacity-0"
      }`}
      aria-hidden
    >
      <img
        src={caveBackground}
        alt=""
        fetchPriority="high"
        decoding="sync"
        className="absolute inset-0 h-full w-full origin-top scale-[1.16] -translate-y-[12%] object-cover"
      />
      <AutoVideo
        src={caveLoopMp4}
        fallbackSrc={caveLoopWebm}
        poster={caveBackground}
        active={visible}
        onReady={handleReady}
        className={`h-full w-full origin-top scale-[1.16] -translate-y-[12%] object-cover transition-opacity duration-300 ${
          videoReady ? "opacity-100" : "opacity-0"
        }`}
      />
      <div className="absolute inset-x-0 top-0 h-[30%] bg-gradient-to-b from-navy-950/40 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-[52%] bg-gradient-to-t from-navy-950 via-navy-950/80 to-transparent" />
    </div>
  );
}

const SceneBackground = memo(SceneBackgroundInner);
export default SceneBackground;
