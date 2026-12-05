import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function base(props: IconProps): IconProps {
  return {
    xmlns: "http://www.w3.org/2000/svg",
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
    ...props,
  };
}

export function IconSearch(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

export function IconBell(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5H3.5S6 15 6 9" />
      <path d="M10.2 20.5a2 2 0 0 0 3.6 0" />
    </svg>
  );
}

export function IconSupport(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 13a8 8 0 0 1 16 0" />
      <rect x="2.5" y="13" width="3.5" height="5.5" rx="1.5" />
      <rect x="18" y="13" width="3.5" height="5.5" rx="1.5" />
      <path d="M18 18.5a3.5 3.5 0 0 1-3.5 3.5H12" />
      <circle cx="11.5" cy="22" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconGift(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3.5" y="8" width="17" height="4" rx="1.2" />
      <path d="M5 12v7.5A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V12" />
      <path d="M12 8v13" />
      <path d="M12 8H8.5a2.2 2.2 0 1 1 0-4.4C10.7 3.6 12 8 12 8Z" />
      <path d="M12 8h3.5a2.2 2.2 0 1 0 0-4.4C13.3 3.6 12 8 12 8Z" />
    </svg>
  );
}

export function IconPickaxe(props: IconProps) {
  return (
    <svg {...base(props)}>
      {/* diagonal handle */}
      <path d="M4.2 19.8 13 11" />
      {/* curved blade crossing the handle top */}
      <path d="M7.2 3.4c4.4-1.2 9.2.4 12.2 3.4 1 1 1.8 2.2 2.3 3.4" />
      {/* blade tips down to the handle head */}
      <path d="M7.2 3.4 11 9.4" />
      <path d="M21.7 10.2 15.2 12" />
    </svg>
  );
}

export function IconDeposit(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 3v11" />
      <path d="m7.5 9.5 4.5 4.5 4.5-4.5" />
      <path d="M4.5 20.5h15" />
    </svg>
  );
}

export function IconWithdraw(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 14V3" />
      <path d="M7.5 7.5 12 3l4.5 4.5" />
      <path d="M4.5 20.5h15" />
    </svg>
  );
}

export function IconTasks(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4.5" y="3.5" width="15" height="17" rx="2.5" />
      <path d="m8.5 10 1.6 1.6 3-3" />
      <path d="M8.5 16.5h7" />
    </svg>
  );
}

export function IconReferral(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="9" cy="8.5" r="3.5" />
      <path d="M3.5 20c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
      <path d="M16 5.6a3.2 3.2 0 0 1 0 5.8" />
      <path d="M17.8 14.6c1.6.7 2.7 2.2 3.2 4.4" />
    </svg>
  );
}

export function IconHome(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 10.5 12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z" />
      <path d="M9.5 20.5v-6h5v6" />
    </svg>
  );
}

export function IconMiners(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M7 3.5h10L21 9l-9 11.5L3 9z" />
      <path d="M3 9h18" />
      <path d="m9.5 9 2.5 11.5L14.5 9 12 4z" />
    </svg>
  );
}

export function IconEarn(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M14.8 9.2c-.5-.9-1.6-1.4-2.8-1.4-1.6 0-2.8.8-2.8 2 0 2.9 5.6 1.5 5.6 4.4 0 1.2-1.2 2-2.8 2-1.2 0-2.3-.5-2.8-1.4" />
      <path d="M12 6v12" />
    </svg>
  );
}

export function IconWallet(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18a2 2 0 0 1 2 2v.5" />
      <rect x="4" y="7.5" width="16.5" height="12" rx="2.5" />
      <path d="M15.5 13.5h5" />
    </svg>
  );
}

export function IconChevronRight(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="m9.5 6 6 6-6 6" />
    </svg>
  );
}

export function IconKebab(props: IconProps) {
  return (
    <svg {...base(props)} strokeWidth={2.4}>
      <path d="M12 5.5v.01M12 12v.01M12 18.5v.01" />
    </svg>
  );
}

/* --- filled brand icons for the Tasks page --- */

export function IconTelegram(props: IconProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" />
    </svg>
  );
}

export function IconX(props: IconProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      <path d="M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z" />
    </svg>
  );
}

export function IconYouTube(props: IconProps) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" aria-hidden {...props}>
      <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
    </svg>
  );
}

export function IconAds(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="3" y="5" width="18" height="13" rx="2.5" />
      <path d="m10.5 9 4.5 2.5-4.5 2.5z" fill="currentColor" stroke="none" />
      <path d="M8.5 20.5h7" />
    </svg>
  );
}

export function IconBolt(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M13 2.5 4.5 13.5H11l-1 8L18.5 10.5H12z" />
    </svg>
  );
}

export function IconCopy(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

export function IconCheck(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M20 6 9 17l-5-5" strokeWidth={2.4} />
    </svg>
  );
}

export function IconShare(props: IconProps) {
  return (
    <svg {...base(props)}>
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98" />
    </svg>
  );
}

export function IconUsers(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

export function IconTrophy(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.45 1-1 1H8c-.55 0-1 .45-1 1v1c0 .55.45 1 1 1h8c.55 0 1-.45 1-1v-1c0-.55-.45-1-1-1h-1c-.55 0-1-.45-1-1v-2.34" />
      <path d="M6 4h12v5c0 3.31-2.69 6-6 6s-6-2.69-6-6V4z" />
    </svg>
  );
}

export function IconBuy(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6 7h12l-1 13H7L6 7z" />
      <path d="M9 7V6a3 3 0 0 1 6 0v1" />
    </svg>
  );
}

/** App logo: rounded square with a crystal bolt glyph. */
export function Logo(props: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 40 40"
      aria-hidden
      {...props}
    >
      <defs>
        <linearGradient id="cm-logo-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2F6BFF" />
          <stop offset="1" stopColor="#123A9E" />
        </linearGradient>
        <linearGradient id="cm-logo-crystal" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#BFE6FF" />
          <stop offset="1" stopColor="#5FB8FF" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="11" fill="url(#cm-logo-bg)" stroke="#6FB4FF" strokeOpacity="0.55" strokeWidth="1.4" />
      <path d="M20 8.5 27.5 17 20 31.5 12.5 17z" fill="url(#cm-logo-crystal)" />
      <path d="M12.5 17h15" stroke="#0D3B8C" strokeWidth="1.3" />
      <path d="M20 8.5 16 17l4 14.5L24 17z" fill="#0D3B8C" fillOpacity="0.22" />
    </svg>
  );
}
