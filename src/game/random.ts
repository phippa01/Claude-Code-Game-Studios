// The seeded random numbers. Every gameplay random call reads rng(), never Math.random.

let seed = 0;

/** Starts the sequence again from this seed. */
export function setSeed(n: number): void {
  seed = n;
}

/** The next number in [0, 1): mulberry32. */
export function rng(): number {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Decoration-only noise: fixed per tile, never touches rng(). */
export function hash(x: number, y: number, k = 0): number {
  let h = Math.imul(x * 374761393 + y * 668265263 + k * 2246822519, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
