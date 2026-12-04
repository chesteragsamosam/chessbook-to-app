/**
 * The CAISSA "Board Core" mark, canonical geometry from docs/BRAND-PROMPT.md (do not redraw).
 * The hairline gap between ring and notches is cut by the mask, never painted.
 * `reversed` is for navy or dark backgrounds: navy fills become Cloud, ring and cyan stay.
 * Decorative: the wordmark or link label next to it carries the name.
 */
type Props = {
  size?: number;
  reversed?: boolean;
  className?: string;
  /** Must be unique on the page when several marks are shown */
  maskId?: string;
};

export function Mark({ size = 32, reversed = false, className, maskId = "caissa-mark-cut" }: Props) {
  const core = reversed ? "#EEF4FF" : "#0B1F44";
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 120 120"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="120">
        <rect width="120" height="120" fill="#FFFFFF" />
        <path
          d="M8.00 60.00L24.00 60.00A36 36 0 0 0 47.10 93.61L41.36 108.55M41.36 11.45L47.10 26.39A36 36 0 0 1 86.75 35.91"
          fill="none"
          stroke="#000000"
          strokeWidth="3"
          strokeLinejoin="round"
        />
      </mask>
      <g mask={`url(#${maskId})`}>
        <path fill="#1662F0" d="M98.64 94.79A52 52 0 1 1 98.64 25.21L74.86 46.62A20 20 0 1 0 74.86 73.38Z" />
        <path
          fill={core}
          d="M41.36 108.55A52 52 0 0 1 8.00 60.00L24.00 60.00A36 36 0 0 0 47.10 93.61ZM41.36 11.45A52 52 0 0 1 98.64 25.21L86.75 35.91A36 36 0 0 0 47.10 26.39Z"
        />
        <path d="M73 60H97" stroke="#12B8E8" strokeWidth="6" strokeLinecap="round" fill="none" />
        <circle cx="105" cy="60" r="7.5" fill="none" stroke="#12B8E8" strokeWidth="3.4" />
        <circle cx="105" cy="60" r="3.4" fill="#12B8E8" />
        <rect x="47" y="47" width="13" height="13" rx="2" fill={core} />
        <rect x="60" y="47" width="13" height="13" rx="2" fill="#12B8E8" />
        <rect x="47" y="60" width="13" height="13" rx="2" fill="#12B8E8" />
        <rect x="60" y="60" width="13" height="13" rx="2" fill={core} />
      </g>
    </svg>
  );
}
