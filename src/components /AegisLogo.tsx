import { ExtensionIconState } from '../engine/types';

interface AegisLogoProps {
  mode?: 'full' | 'emblem' | 'extension';
  size?: number;
  state?: ExtensionIconState;
  inverted?: boolean;
  className?: string;
}

/**
 * Exact visual emblem specified in AegisMask Product Specification §2:
 * Rounded navy shield outline, two sleek horizontal visor bars representing
 * a protective mask, and a lower-right emerald checkmark badge (or state dot
 * in 16px-48px browser extension toolbar icon mode).
 */
export function AegisLogo({
  mode = 'emblem',
  size = 32,
  state = 'active',
  inverted = false,
  className = '',
}: AegisLogoProps) {
  const shieldFill = inverted ? '#1E293B' : '#0F172A';
  const shieldStroke = inverted ? '#64748B' : '#0F172A';
  const visorFill = '#FFFFFF';
  const visorSecondary = '#93C5FD';

  const badgeColor =
    state === 'alert'
      ? '#DC2626'
      : state === 'nudge'
        ? '#D97706'
        : '#059669';

  const svgMark = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-hidden="true"
    >
      {/* Rounded geometric shield */}
      <path
        d="M20 3L6.5 8.2C5.6 8.55 5 9.42 5 10.38V19.6C5 28.08 11.15 34.48 19.16 36.82C19.71 36.98 20.29 36.98 20.84 36.82C28.85 34.48 35 28.08 35 19.6V10.38C35 9.42 34.4 8.55 33.5 8.2L20 3Z"
        fill={shieldFill}
        stroke={shieldStroke}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Subtle inner perimeter */}
      <path
        d="M20 6.2L8.8 10.5C8.32 10.68 8 11.15 8 11.67V19.4C8 26.26 12.93 31.52 19.42 33.55C19.8 33.67 20.2 33.67 20.58 33.55C27.07 31.52 32 26.26 32 19.4V11.67C32 11.15 31.68 10.68 31.2 10.5L20 6.2Z"
        stroke={inverted ? '#334155' : '#1E293B'}
        strokeWidth="1"
      />
      {/* Two sleek horizontal visor bars representing the protective mask */}
      <rect x="11" y="14.5" width="18" height="3.6" rx="1.8" fill={visorFill} />
      <rect x="13" y="20.2" width="14" height="3.2" rx="1.6" fill={visorSecondary} />

      {mode === 'extension' ? (
        /* High-contrast state indicator dot for 16px-48px toolbar icon */
        <circle
          cx="31"
          cy="30"
          r="6"
          fill={badgeColor}
          stroke={inverted ? '#0F172A' : '#FFFFFF'}
          strokeWidth="2.2"
        />
      ) : (
        /* Lower-right emerald checkmark badge symbolizing safe, verified prompts */
        <g>
          <circle
            cx="30.5"
            cy="29.5"
            r="7"
            fill={badgeColor}
            stroke={inverted ? '#0F172A' : '#FFFFFF'}
            strokeWidth="2"
          />
          <path
            d="M27.3 29.6L29.4 31.7L33.7 27.4"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      )}
    </svg>
  );

  if (mode !== 'full') {
    return <span className={`inline-flex items-center justify-center ${className}`}>{svgMark}</span>;
  }

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      {svgMark}
      <span
        className={`font-display text-lg font-bold tracking-tight whitespace-nowrap ${
          inverted ? 'text-white' : 'text-[#0F172A]'
        }`}
      >
        AegisMask
      </span>
    </span>
  );
}
