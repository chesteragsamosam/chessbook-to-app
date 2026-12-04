/**
 * Brand tokens for places CSS classes can't reach: SVG attributes and the chessboard's inline
 * styles. Mirrors the @theme block in src/app/globals.css; change both together.
 */
export const BRAND = {
  ink: "#0B1F44",
  navy3: "#17336A",
  accent: "#1662F0",
  cloud: "#EEF4FF",
  mute: "#4A5A78",
  dim: "#5E6E8E",
  haze: "#B9CCEC",
  hazeDim: "#8FA6CC",
  danger: "#B3261E",
} as const;

/** A token with transparency, e.g. for highlights drawn over the board. */
export function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255} / ${alpha})`;
}
