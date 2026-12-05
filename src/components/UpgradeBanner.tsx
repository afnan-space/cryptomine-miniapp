import { memo } from "react";
import upgradeBanner from "../assets/upgrade-banner.webp";

/**
 * Promotional banner below the quick actions.
 * The supplied artwork already contains the title, subtitle and decorations;
 * the component just displays it full-width and keeps it clickable.
 */
function UpgradeBannerInner({ onClick }: { onClick: () => void }) {
  return (
    <section className="mt-1.5 px-3">
      <button
        type="button"
        onClick={onClick}
        aria-label="Upgrade Mining Power — Get higher rewards!"
        className="block w-full transition-all duration-150 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-neon/80 focus-visible:ring-offset-2 focus-visible:ring-offset-navy-950 active:scale-[0.98]"
      >
        <img
          src={upgradeBanner}
          alt=""
          decoding="async"
          className="h-auto w-full select-none object-contain drop-shadow-[0_10px_30px_rgba(123,77,255,0.45)]"
          draggable={false}
        />
      </button>
    </section>
  );
}

const UpgradeBanner = memo(UpgradeBannerInner);
export default UpgradeBanner;
