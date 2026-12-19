export function BrandMark({ className = 'w-6 h-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect x="2" y="2" width="24" height="24" rx="6" className="fill-blue-700 dark:fill-blue-500" />
      <path
        d="M9.5 14.5L12.6 17.6L18.8 10.6"
        stroke="white"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <rect
        x="6.5"
        y="6.5"
        width="15"
        height="15"
        rx="3"
        stroke="white"
        strokeOpacity="0.28"
        strokeWidth="1.2"
      />
    </svg>
  );
}
