/**
 * Shared atmospheric midnight-navy to deep-teal backdrop with subtle halftone dots
 * and translucent cyan/emerald wave lines matching the AppReady AI auth references.
 */
export function AppBackdrop({ intensity = 'full' }: { intensity?: 'full' | 'subtle' }) {
  const opacityClass = intensity === 'subtle' ? 'opacity-65' : 'opacity-100';

  return (
    <div
      className={`pointer-events-none fixed inset-0 overflow-hidden -z-10 ${opacityClass}`}
      aria-hidden="true"
    >
      {/* Core midnight-navy -> deep-teal gradient field */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 75% 58% at 18% 12%, rgba(21, 68, 168, 0.44) 0%, transparent 62%), radial-gradient(ellipse 70% 60% at 88% 82%, rgba(6, 114, 118, 0.40) 0%, transparent 64%), linear-gradient(155deg, #061028 0%, #07152e 45%, #061c28 100%)',
        }}
      />

      {/* Corner dot matrices shown on tablet/desktop only for a clean mobile canvas */}
      <div className="hidden sm:block dot-matrix absolute -top-6 right-0 w-72 h-72 opacity-40 [mask-image:radial-gradient(ellipse_at_top_right,black_20%,transparent_72%)]" />
      <div className="hidden sm:block dot-matrix absolute bottom-0 -left-6 w-72 h-72 opacity-30 [mask-image:radial-gradient(ellipse_at_bottom_left,black_18%,transparent_70%)]" />

      {/* Subtle translucent flowing cyan/emerald wave lines (desktop/tablet only) */}
      <svg
        viewBox="0 0 1440 900"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        className="hidden sm:block absolute inset-0 w-full h-full opacity-25"
      >
        <defs>
          <linearGradient id="wave-top" x1="0" y1="220" x2="1080" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#00E5FF" stopOpacity="0.48" />
            <stop offset="65%" stopColor="#0080FF" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#00E676" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="wave-bottom" x1="420" y1="840" x2="1440" y2="620" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#00E5FF" stopOpacity="0" />
            <stop offset="45%" stopColor="#00E676" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#00E5FF" stopOpacity="0.42" />
          </linearGradient>
        </defs>
        <path
          d="M-60 285C160 320 265 130 480 140C695 150 770 40 980 25"
          stroke="url(#wave-top)"
          strokeWidth="1.6"
        />
        <path
          d="M-60 340C200 370 310 190 540 200C760 210 860 95 1090 70"
          stroke="url(#wave-top)"
          strokeWidth="1"
          strokeOpacity="0.55"
        />
        <path
          d="M360 880C660 760 890 860 1160 700C1290 622 1380 620 1500 660"
          stroke="url(#wave-bottom)"
          strokeWidth="1.4"
        />
        <path
          d="M520 910C820 790 1000 880 1270 740C1360 695 1430 690 1520 715"
          stroke="url(#wave-bottom)"
          strokeWidth="0.9"
          strokeOpacity="0.45"
        />
      </svg>
    </div>
  );
}
