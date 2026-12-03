import AutoVideo from "./AutoVideo";
import caveBackground from "../assets/cave-background.webp";
import caveLoop from "../assets/cave-background-loop.webm";

/**
 * Full-screen looping cave environment (user-supplied WebM) fixed behind
 * the page, with navy gradients top/bottom so UI stays readable.
 * The static cave image acts as poster while the video loads.
 */
export default function SceneBackground() {
  return (
    <div className="fixed inset-0 -z-10 overflow-hidden bg-navy-950" aria-hidden>
      <AutoVideo
        src={caveLoop}
        poster={caveBackground}
        className="h-full w-full origin-top scale-[1.16] -translate-y-[12%] object-cover"
      />
      {/* top stays clear — video visible from the very top of the screen; only a
          faint edge tint, and a dark gradient at the bottom keeps cards readable */}
      <div className="absolute inset-x-0 top-0 h-[30%] bg-gradient-to-b from-navy-950/40 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-[52%] bg-gradient-to-t from-navy-950 via-navy-950/80 to-transparent" />
    </div>
  );
}
