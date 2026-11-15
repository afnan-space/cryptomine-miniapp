import type { TabId } from "./BottomNavbarTypes";

export type { TabId };

export interface Tab {
  id: TabId;
  label: string;
  /** Square tile artwork with icon + label baked in (public path). */
  tile: string;
}

export const TABS: Tab[] = [
  { id: "home", label: "Home", tile: "/assets/tile-home.png" },
  { id: "miners", label: "Miners", tile: "/assets/tile-miners.png" },
  { id: "tasks", label: "Tasks", tile: "/assets/tile-tasks.png" },
  { id: "earn", label: "Earn", tile: "/assets/tile-earn.png" },
  { id: "wallet", label: "Wallet", tile: "/assets/tile-wallet.png" },
];

/**
 * Bottom navigation made of the supplied square tile icons (icon + label
 * baked into each image). No background frame — just a faint dark strip
 * for readability behind the tiles. The active tab gets a golden glow
 * and a slight lift; artwork itself is never recolored.
 */
export default function BottomNavbar({
  active,
  onChange,
}: {
  active: TabId;
  onChange: (tab: TabId) => void;
}) {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 bg-gradient-to-t from-navy-950 via-navy-950/80 to-transparent pt-2 pb-[calc(0.4rem+env(safe-area-inset-bottom,0px))]"
      aria-label="Main navigation"
    >
      <div className="mx-auto grid w-full max-w-md grid-cols-5 justify-items-center px-2">
        {TABS.map(({ id, label, tile }) => {
          const isActive = id === active;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onChange(id)}
              aria-current={isActive ? "page" : undefined}
              aria-label={label}
              className={`relative flex flex-col items-center justify-center rounded-xl transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neon-cyan/70 active:scale-95 ${
                isActive
                  ? "-translate-y-1.5 scale-105"
                  : "hover:scale-102"
              }`}
            >
              {/* Crisp active glow strictly BEHIND the tile image, never filtering/blurring the artwork */}
              {isActive && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute -inset-1 rounded-2xl bg-amber-400/25 blur-sm -z-10"
                />
              )}

              <img
                src={tile}
                alt=""
                draggable={false}
                className="h-[min(14.5vw,3.5rem)] w-[min(14.5vw,3.5rem)] select-none object-contain [image-rendering:-webkit-optimize-contrast]"
              />

              {/* Crisp active indicator dot underneath */}
              {isActive && (
                <span
                  aria-hidden
                  className="mt-0.5 h-1 w-3.5 rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 shadow-[0_0_8px_rgba(255,201,60,0.9)]"
                />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
