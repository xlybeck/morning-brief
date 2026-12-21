interface BrandMarkProps {
  className?: string;
}

export function BrandMark({ className = 'w-5 h-5 shrink-0' }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path d="M8 18.5A8 8 0 0 1 24 18.5Z" fill="#F2BE71" />
      <line
        x1="4.5"
        y1="18.5"
        x2="27.5"
        y2="18.5"
        stroke="#9C8F7F"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <line
        x1="8.5"
        y1="22.5"
        x2="23.5"
        y2="22.5"
        stroke="#A1CAFB"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeOpacity="0.9"
      />
      <line
        x1="12"
        y1="26"
        x2="20"
        y2="26"
        stroke="#9C8F7F"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeOpacity="0.75"
      />
    </svg>
  );
}
