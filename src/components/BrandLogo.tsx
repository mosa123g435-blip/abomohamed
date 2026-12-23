interface BrandLogoProps {
  size?: number;
  className?: string;
}

export function BrandLogo({ size = 32, className = '' }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect width="128" height="128" rx="28" fill="#0F766E" />
      <rect x="34" y="28" width="48" height="78" rx="10" stroke="#FFFFFF" strokeWidth="6.5" />
      <rect x="50" y="37" width="16" height="4.5" rx="2.25" fill="#FFFFFF" />
      <rect x="48" y="92" width="20" height="4" rx="2" fill="#FFFFFF" />
      <path d="M84 36C90.5 36.5 96 42 96.5 48.5" stroke="#FFFFFF" strokeWidth="5.5" strokeLinecap="round" />
      <path d="M84 24C97 25 108 36 109 49" stroke="#FFFFFF" strokeWidth="5.5" strokeLinecap="round" />
    </svg>
  );
}
