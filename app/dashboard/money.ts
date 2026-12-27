export function usd(v: number): string {
  if (v === 0) return "$0";
  if (v < 0.01) return `$${v.toFixed(4)}`;
  return `$${v.toFixed(2)}`;
}

/** With + (gain) or − (loss) in front. */
export function signedUsd(v: number): string {
  if (v === 0) return usd(0);
  return `${v > 0 ? "+" : "−"}${usd(Math.abs(v))}`;
}
