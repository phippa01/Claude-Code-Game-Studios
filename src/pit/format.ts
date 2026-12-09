// How the pit's numbers are written on screen. No browser in here.

/** Dollars in short form: $420, $85k, $1.42M, with the sign in front. */
export function fmtCash(n: number): string {
  const a = Math.abs(n), sign = n < 0 ? '-$' : '$';
  if (a >= 999500) return `${sign}${(a / 1e6).toFixed(2)}M`;
  if (a >= 1000) return `${sign}${Math.round(a / 1000)}k`;
  return `${sign}${Math.round(a)}`;
}

/** Truckloads as tonnes: whole, with thousands separators. */
export function fmtTonnes(loads: number, payload: number): string {
  return `${Math.round(loads * payload).toLocaleString('en-US')} t`;
}

/** A ratio to one decimal place, as "2.4 : 1"; a dash when there is nothing to divide by. */
export function fmtRatio(r: number, known: boolean): string {
  return known ? `${r.toFixed(1)} : 1` : '–';
}
