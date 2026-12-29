import { dasin } from "../math/dmath";

/** The way over the ground between two points of a sphere that lie `chord` km apart, straight. */
export function arcKm(chord: number, radius: number): number {
  const half = chord / (2 * radius);
  const q = half * half;
  // Up to some 11 degrees the first terms of the arcsine are good to a hundredth of a millimetre.
  if (q < 0.01) {
    return (
      chord * (1 + q * (1 / 6 + q * (3 / 40 + q * (5 / 112 + q * (35 / 1152 + (q * 63) / 2816)))))
    );
  }
  return 2 * radius * dasin(Math.min(1, half));
}
