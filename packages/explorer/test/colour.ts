/** Colours as eyes see them, for the tests of the palette. A colour is sRGB, 0 to 255. */
export type Rgb = readonly [r: number, g: number, b: number];

export const rgbOf = (css: string): Rgb =>
  css
    .match(/[\d.]+/g)!
    .slice(0, 3)
    .map(Number) as never;
export const over = (top: Rgb, alpha: number, ground: Rgb): Rgb =>
  top.map((v, i) => v * alpha + ground[i]! * (1 - alpha)) as never;

/** How a colour looks to all three kinds of cones, or to eyes that lack those for red or green. */
export type Sight = "full" | "no red" | "no green";
export const SIGHTS: readonly Sight[] = ["full", "no red", "no green"];

/** Machado, Oliveira and Fernandes (2009), severity 1, on linear light. */
const LACK: Record<Sight, readonly (readonly number[])[]> = {
  full: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  "no red": [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  "no green": [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
};

function linear(colour: Rgb): number[] {
  return colour.map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
}

const times = (m: readonly (readonly number[])[], v: readonly number[]): number[] =>
  m.map((row) => row[0]! * v[0]! + row[1]! * v[1]! + row[2]! * v[2]!);

/** CIELAB (white D65): lightness, and how far towards red and towards yellow. */
export function lab(colour: Rgb, sight: Sight = "full"): [L: number, a: number, b: number] {
  const seen = times(LACK[sight], linear(colour)).map((v) => Math.min(1, Math.max(0, v)));
  const xyz = times(
    [
      [0.4124564 / 0.95047, 0.3575761 / 0.95047, 0.1804375 / 0.95047],
      [0.2126729, 0.7151522, 0.072175],
      [0.0193339 / 1.08883, 0.119192 / 1.08883, 0.9503041 / 1.08883],
    ],
    seen,
  );
  const [x, y, z] = xyz.map((t) =>
    t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116,
  ) as [number, number, number];
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** How different two colours look (CIEDE2000): 1 can just be seen, 10 is seen at a glance. */
export function difference(p: Rgb, q: Rgb, sight: Sight = "full"): number {
  const RAD = Math.PI / 180;
  const [l1, a1, b1] = lab(p, sight);
  const [l2, a2, b2] = lab(q, sight);
  const mean = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const g = 0.5 * (1 - Math.sqrt(mean ** 7 / (mean ** 7 + 25 ** 7)));
  const [c1, c2] = [Math.hypot((1 + g) * a1, b1), Math.hypot((1 + g) * a2, b2)];
  const hue = (a: number, b: number): number => (Math.atan2(b, (1 + g) * a) / RAD + 360) % 360;
  const [h1, h2] = [hue(a1, b1), hue(a2, b2)];
  const turn = ((h2 - h1 + 540) % 360) - 180;
  const dH = 2 * Math.sqrt(c1 * c2) * Math.sin((turn / 2) * RAD);
  const [l, c, h] = [(l1 + l2) / 2, (c1 + c2) / 2, (h1 + turn / 2 + 360) % 360];
  const t =
    1 -
    0.17 * Math.cos((h - 30) * RAD) +
    0.24 * Math.cos(2 * h * RAD) +
    0.32 * Math.cos((3 * h + 6) * RAD) -
    0.2 * Math.cos((4 * h - 63) * RAD);
  const dl = (l2 - l1) / (1 + (0.015 * (l - 50) ** 2) / Math.sqrt(20 + (l - 50) ** 2));
  const dc = (c2 - c1) / (1 + 0.045 * c);
  const dh = dH / (1 + 0.015 * c * t);
  const bend =
    -Math.sin(60 * Math.exp(-(((h - 275) / 25) ** 2)) * RAD) *
    2 *
    Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7));
  return Math.sqrt(dl ** 2 + dc ** 2 + dh ** 2 + bend * dc * dh);
}

/** The contrast of two colours as WCAG 2 has it: 4.5 for text. */
export function contrast(p: Rgb, q: Rgb): number {
  const [a, b] = [p, q].map((colour) => {
    const [r, g, bl] = linear(colour) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl + 0.05;
  }) as [number, number];
  return Math.max(a, b) / Math.min(a, b);
}
