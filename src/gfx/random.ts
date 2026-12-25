/**
 * small, fast seeded random generator (mulberry32), numbers in 0..1.
 * Changing it changes what every saved seed looks like: raise `version` in
 * CircleCanvas if you do.
 */
export const seededRandom = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
  t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
