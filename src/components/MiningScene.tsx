import AutoVideo from "./AutoVideo";
import minerQuantum from "../assets/miner-quantum.webm";

/**
 * The mining machine animation (transparent WebM) floating in the middle
 * of the cave environment. object-contain keeps the original aspect ratio.
 */
export default function MiningScene() {
  return (
    <section
      className="relative flex min-h-[42vh] items-center justify-center px-4 py-6"
      aria-label="Mining environment"
    >
      {/* soft glow behind the machine */}
      <div className="animate-pulse-glow absolute left-1/2 top-1/2 h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-electric/25 blur-[70px]" aria-hidden />
      <div className="absolute left-1/2 top-1/2 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full bg-neon-cyan/10 blur-[40px]" aria-hidden />

      <AutoVideo
        src={minerQuantum}
        className="animate-float relative z-10 h-[min(38vh,330px)] w-auto max-w-full object-contain drop-shadow-[0_18px_35px_rgba(0,0,0,0.55)]"
      />
    </section>
  );
}
