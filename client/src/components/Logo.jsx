export function LogoMark({ size = 36 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="16" fill="#0d8178" />
      <g transform="rotate(-40 32 32)">
        <rect x="14" y="22" width="36" height="20" rx="10" fill="#fff" />
        <path d="M32 22h8a10 10 0 0 1 0 20h-8z" fill="#99eadb" />
      </g>
      <path d="M45 11c-6.5 0-10.5 4-10.5 10.5C41 21.5 45 17.5 45 11z" fill="#fbbf24" />
    </svg>
  );
}

export function Logo({ light = false, subtitle = 'Pharmacy Inventory' }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark />
      <div className="leading-tight">
        <div className={`text-[17px] font-extrabold tracking-tight ${light ? 'text-white' : 'text-ink'}`}>Gamot<span className={light ? 'text-brand-300' : 'text-brand-600'}>Gabay</span></div>
        <div className={`text-[10px] font-semibold tracking-[0.14em] uppercase ${light ? 'text-brand-200/70' : 'text-slate-500'}`}>{subtitle}</div>
      </div>
    </div>
  );
}
