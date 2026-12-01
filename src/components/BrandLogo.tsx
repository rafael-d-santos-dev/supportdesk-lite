interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  theme?: 'dark' | 'light';
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'h-7 w-7',
  md: 'h-8 w-8',
  lg: 'h-10 w-10',
} as const;

export function BrandMark({
  size = 'md',
  theme = 'dark',
  className = '',
}: BrandMarkProps) {
  const secondaryFill = theme === 'dark' ? '#BFDBFE' : '#DBEAFE';

  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={`shrink-0 ${SIZE_CLASSES[size]} ${className}`}
    >
      <rect width="32" height="32" rx="8" fill="#2563EB" />
      <path
        d="M6.5 9.5A3 3 0 0 1 9.5 6.5H19A2.5 2.5 0 0 1 21.5 9V11.5A2.5 2.5 0 0 1 19 14H11.2L8 16.8A0.85 0.85 0 0 1 6.5 16.15V9.5Z"
        fill="#FFFFFF"
      />
      <path
        d="M25.5 22.5A3 3 0 0 1 22.5 25.5H13A2.5 2.5 0 0 1 10.5 23V20.5A2.5 2.5 0 0 1 13 18H20.8L24 15.2A0.85 0.85 0 0 1 25.5 15.85V22.5Z"
        fill={secondaryFill}
      />
    </svg>
  );
}

interface BrandLogoProps {
  variant?: 'full' | 'symbol';
  theme?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function BrandLogo({
  variant = 'full',
  theme = 'dark',
  size = 'md',
  className = '',
}: BrandLogoProps) {
  if (variant === 'symbol') {
    return <BrandMark size={size} theme={theme} className={className} />;
  }

  const primaryText = theme === 'dark' ? 'text-white' : 'text-slate-900';
  const accentText = theme === 'dark' ? 'text-blue-400' : 'text-blue-600';
  const liteText = theme === 'dark' ? 'text-slate-400' : 'text-slate-500';
  const textSize =
    size === 'lg'
      ? 'text-lg'
      : size === 'sm'
        ? 'text-[15px]'
        : 'text-base';

  return (
    <span
      className={`inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}
    >
      <BrandMark size={size} theme={theme} />
      <span
        className={`font-display ${textSize} leading-none tracking-[-0.025em]`}
      >
        <span className={`font-bold ${primaryText}`}>Support</span>
        <span className={`font-semibold ${accentText}`}>Desk</span>
        <span className={`ml-1.5 font-medium ${liteText}`}>Lite</span>
      </span>
    </span>
  );
}
