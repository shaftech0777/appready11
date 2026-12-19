import { useId } from 'react';

/**
 * Signature AppReady AI ribbon "A" emblem with blue->cyan left leg,
 * white/silver right leg, cyan->emerald checkmark swoosh, and 2x2 app grid.
 */
export function BrandMark({ className = 'w-8 h-8' }: { className?: string }) {
  const uid = useId().replace(/:/g, '');
  const leftGrad = `ar-left-${uid}`;
  const rightGrad = `ar-right-${uid}`;
  const checkGrad = `ar-check-${uid}`;

  return (
    <svg
      viewBox="0 0 120 112"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={leftGrad} x1="16" y1="98" x2="62" y2="12" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0052FF" />
          <stop offset="52%" stopColor="#00B8FF" />
          <stop offset="100%" stopColor="#38F4FF" />
        </linearGradient>
        <linearGradient id={rightGrad} x1="56" y1="12" x2="96" y2="98" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="68%" stopColor="#E6F0FA" />
          <stop offset="100%" stopColor="#B4C8E4" />
        </linearGradient>
        <linearGradient id={checkGrad} x1="42" y1="68" x2="112" y2="18" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#00D9FF" />
          <stop offset="48%" stopColor="#00E699" />
          <stop offset="100%" stopColor="#6BFF8E" />
        </linearGradient>
      </defs>

      {/* Back white/silver right leg forming the rounded arch */}
      <path
        d="M49 18C53.5 9.5 66.5 9.5 71 18L102 96H79.5L59.5 41L49 18Z"
        fill={`url(#${rightGrad})`}
      />

      {/* Front vivid blue->cyan left leg */}
      <path
        d="M14 96L47.5 18.5C51.2 10.2 61.8 8.8 66.6 15.2C61.2 14.5 55.2 18.2 52 25L33.5 71C31.2 76.5 29.8 84.5 34.5 96H14Z"
        fill={`url(#${leftGrad})`}
      />
      <path
        d="M27 96L54.5 33L67 48L44.5 96H27Z"
        fill="#0044CC"
        fillOpacity="0.22"
      />

      {/* Dynamic cyan->emerald checkmark swoosh */}
      <path
        d="M40.5 53.5C47 52.8 53 56.8 59.2 64.5C73.5 46.5 90.8 29.5 113 18.5C95.5 32.5 77.5 54 61 77C56.8 79.5 52.5 78.2 49.6 73.5C46 67.8 43.2 61.2 40.5 53.5Z"
        fill={`url(#${checkGrad})`}
      />

      {/* Crisp 2x2 white mobile app grid below checkmark */}
      <g fill="#F8FAFC">
        <rect x="44" y="81" width="7.2" height="7.2" rx="1.6" />
        <rect x="53.6" y="81" width="7.2" height="7.2" rx="1.6" />
        <rect x="44" y="90.6" width="7.2" height="7.2" rx="1.6" />
        <rect x="53.6" y="90.6" width="7.2" height="7.2" rx="1.6" />
      </g>
    </svg>
  );
}

export function BrandWordmark({
  size = 'md',
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  const sizes = {
    sm: 'text-base',
    md: 'text-lg',
    lg: 'text-2xl',
    xl: 'text-4xl',
  };
  return (
    <span className={`font-display font-extrabold tracking-tight whitespace-nowrap shrink-0 ${sizes[size]} ${className}`}>
      <span className="text-white">AppReady</span>
      <span className="text-brand-gradient ml-[1px]">AI</span>
    </span>
  );
}
