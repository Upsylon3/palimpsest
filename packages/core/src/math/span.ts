/** The length of a vector. `Math.hypot` may differ in its last digit from one browser to another. */
export const span = (x: number, y: number): number => Math.sqrt(x * x + y * y);
