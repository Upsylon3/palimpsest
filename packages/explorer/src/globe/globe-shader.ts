import { GROUND } from "../map/atlas/climate.js";
import { INK, LAND, RIPPLE_HALF_WIDTH, RIPPLES } from "../map/atlas/palette.js";
import {
  HATCH_THINNER,
  LIT_EDGE_WIDTH,
  PAINTED_LAND,
  PAPER,
  VEIL_ALPHA,
} from "../map/overlay/palette.js";
import { SHIP_DOT, SHIP_GAP } from "../map/overlay/routes.js";
import { HATCHED, LIT, MOST_OUTLINES, NOBODY, WHICH, WIDTH_PARTS } from "./colours.js";
import { RIM_SHARE, SHALLOW } from "./faces.js";
import {
  BLOTCH,
  BLOTCH_MOST,
  LIGHT_FULL,
  NET_DEG,
  NET_THINS_DEG,
  rgbOf,
  RING_INK,
  RING_PX,
  SHADE,
  SHADOW,
  STAIN,
  STAIN_MOST,
  SUNLIGHT,
  type Rgb,
} from "./look.js";

// The numbers of the look, as the graphics card reads them.
const num = (v: number): string => (Number.isInteger(v) ? `${v}.` : `${v}`);
const vec = (rgb: Rgb): string => `vec3(${rgb.map((v) => num(v / 255)).join(", ")})`;
const css = (colour: string): string => vec(rgbOf(colour));

/** One triangle over the whole picture. */
export const WHOLE = `#version 300 es
const vec2 CORNERS[3] = vec2[3](vec2(-1., -1.), vec2(3., -1.), vec2(-1., 3.));
void main() { gl_Position = vec4(CORNERS[gl_VertexID], 0., 1.); }`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
precision highp usampler2DArray;
precision highp usampler2D;
`;

/** What the table of colours says of a region (\`colours.ts\`), in two numbers. */
const TABLE = `
uniform usampler2D table;
uniform int regions;
const uint OPEN_SEA = 65535u;
uvec2 lookOf(uint region) {
  if (int(region) >= regions) return uvec2(0u, ${NOBODY}u);
  return texelFetch(table, ivec2(region & 255u, region >> 8), 0).rg;
}
`;

/**
 * Paints one side of the cube with which colour each dot has, a bit in each channel. Read from
 * afar such a picture tells how much of the land around has another one.
 */
export const WHICH_COLOUR = `${HEAD}${TABLE}
uniform usampler2DArray province;
uniform sampler2DArray ground;
uniform bool byClimate;
uniform int side;
uniform int level;
out vec4 bits;
void main() {
  ivec3 at = ivec3(gl_FragCoord.xy, side);
  uint region = byClimate
    ? uint(texelFetch(ground, at, level).r * 255. + .5)
    : texelFetch(province, at, level).r;
  uint which = (lookOf(region).x >> 24) & ${WHICH}u;
  bits = vec4(which & 1u, (which >> 1) & 1u, (which >> 2) & 1u, (which >> 3) & 1u);
}`;

/** How bright the ball is, as `ballLight` has it. */
const BALL_LIGHT = `
float ballLight(vec2 q, float sine) {
  return min(1.06, (.66 + .36 * sqrt(sine)) * (.94 + .1 * (.6 * q.y - .5 * q.x + .5 * sine)));
}
`;

export const GLOBE = `${HEAD}${TABLE}${BALL_LIGHT}
uniform usampler2DArray province;
/** How far the shore is, and the light. */
uniform sampler2DArray relief;
uniform sampler2DArray ground;
uniform sampler2DArray paper;
uniform sampler2DArray nearby;

uniform vec2 middle;
/** Radians between two px in the middle of the ball, and across a dot. */
uniform float perPx;
uniform float perDot;
uniform float side0;
uniform float levels;
uniform float dpr;
/** What points right, up and at the reader; and east, north and up in the middle of the sheet. */
uniform mat3 ball;
uniform mat3 sheet;
uniform vec2 onSheet;
uniform float unrolled;

uniform bool byClimate;
uniform bool isPainted;
uniform bool isLit;
/** The colour of what stands out, how much of it covers the land, and what its edge has. */
uniform vec4 litInk;
uniform vec3 litEdge;
uniform vec3 sea;
uniform vec3 deepSea;
uniform float net;
uniform float seaMottle;
uniform float landMottle;
uniform float coast;
uniform float wash;
uniform float uneven;
uniform vec2 rims[4];
/** How much paint gathers close to the edge of a colour and farther in, and over how many px. */
uniform vec2 gathers;
uniform vec2 reaches;
/** Two pens: colour and strength, and half the width in px. */
uniform vec4 pen[2];
uniform float penWidth[2];
uniform float hatchGap;
uniform float hatchLine;
/** The outlines round lands that stand out: by province a bit for each that it is in, */
uniform usampler2D marks;
uniform int outlines;
/** the ink and how much of it the line has, how much covers the land, and whether it is dashed. */
uniform vec4 outlineInk[${MOST_OUTLINES}];
uniform vec2 outlineLand[${MOST_OUTLINES}];
/** Half the width of the line in px, and from dash to dash, in dots. */
uniform float outlineWidth;
uniform float dashGap;
out vec4 colour;

const float HALF_PI = 1.57079632679;
const float EDGE = ${num(1 / RIM_SHARE)};
const vec3 CLIMATE[16] = vec3[16](${Array.from({ length: 16 }, (_, b) => vec(GROUND[b] ?? rgbOf(LAND))).join(", ")});

vec3 placeAt(vec2 q) {
  vec3 d = ball * vec3(q, sqrt(max(0., 1. - dot(q, q))));
  if (unrolled > 0.) {
    vec2 e = onSheet + q;
    float far = length(e);
    d = mix(d, sheet * vec3(e * (far < 1e-6 ? 1. : sin(far) / far), cos(far)), unrolled);
  }
  return d;
}
int sideOf(vec3 d) {
  vec3 a = abs(d);
  if (a.x >= a.y && a.x >= a.z) return d.x > 0. ? 0 : 1;
  if (a.y >= a.z) return d.y > 0. ? 2 : 3;
  return d.z > 0. ? 4 : 5;
}
/** Where a place lies on a side of the cube, or a little beyond its edge. */
vec2 onSide(vec3 d, int side) {
  vec2 ab = side < 2 ? d.yz / abs(d.x) : side < 4 ? d.xz / abs(d.y) : d.xy / abs(d.z);
  return EDGE + (atan(ab) / HALF_PI + .5) * (1. - 2. * EDGE);
}

float shoreDots(float code) {
  float a = abs(code - 128.);
  float dots = a <= 64. ? a / 32. : 2. + 50. * pow((a - 64.) / 63., 1.7);
  return code < 128. ? -dots : dots;
}

/** The two looks around a px that count the most, and how far the border between them is, in dots. */
struct Two { uint own; uint other; float off; };
Two nearestTwo(uint look[16], float weight[16], float all) {
  uvec4 four = uvec4(look[5], look[6], look[9], look[10]);
  vec4 sum = vec4(0.);
  for (int k = 0; k < 16; k++) sum += weight[k] * vec4(equal(uvec4(look[k]), four));
  int best = 0;
  for (int k = 1; k < 4; k++) if (sum[k] > sum[best]) best = k;
  Two two = Two(four[best], four[best], 0.);
  float second = -1.;
  for (int k = 0; k < 4; k++) {
    if (four[k] == four[best] || sum[k] <= second) continue;
    second = sum[k];
    two.other = four[k];
  }
  if (second < 0.) second = all - sum[best];
  float lead = (sum[best] - second) / all;
  two.off = .98 * lead * (1. + .4 * lead * lead * lead);
  return two;
}

vec3 over(vec3 under, vec3 paint, float share) { return mix(under, paint, share); }

/** The outlines over what is painted. \`dots\` of the largest picture lie on a px. */
vec3 outlined(vec3 seen, vec2 at, int side, float dots, float inland, float soft, float land) {
  // The dots are as large as the line is wide, or none would tell how far off its middle is.
  int L = int(clamp(ceil(log2(dots * (outlineWidth + .5)) - .3), 0., levels - 1.));
  float size = side0 / exp2(float(L));
  vec2 on = at * size - .5;
  ivec2 first = ivec2(floor(on)) - 1;
  vec2 part = on - vec2(first);
  ivec2 last = ivec2(int(size) - 1);
  vec4 within = vec4(0.);
  float all = 1e-6;
  for (int k = 0; k < 16; k++) {
    ivec2 ij = ivec2(k & 3, k >> 2);
    uint region = texelFetch(province, ivec3(clamp(first + ij, ivec2(0), last), side), L).r;
    if (region == OPEN_SEA) continue;
    vec2 off = vec2(ij) - part;
    float near = max(0., 1. - dot(off, off) / 4.);
    ivec2 look = ivec2(region & 255u, region >> 8);
    uint bits = look.y < textureSize(marks, 0).y ? texelFetch(marks, look, 0).r : 0u;
    all += near * near;
    within += near * near * vec4(bits & 1u, (bits >> 1) & 1u, (bits >> 2) & 1u, (bits >> 3) & 1u);
  }
  within /= all;
  vec4 lead = 2. * within - 1.;
  vec4 off = .98 * lead * (1. + .4 * abs(lead * lead * lead)) * exp2(float(L)) * perDot / perPx;
  vec2 dash = sin(at * side0 * 3.14159265 / dashGap);
  float left = clamp(dash.x * dash.y * 4. + .5, 0., 1.);
  float shore = clamp((outlineWidth - abs(inland)) / soft + .5, 0., 1.);
  for (int m = 0; m < outlines; m++) {
    float inside = clamp(off[m] / soft + .5, 0., 1.);
    seen = over(seen, outlineInk[m].rgb, outlineLand[m].x * inside * land);
    bool isMixed = within[m] > .001 && within[m] < .999;
    float line = isMixed ? land * clamp((outlineWidth - abs(off[m])) / soft + .5, 0., 1.) : 0.;
    line = max(line, inside * shore);
    seen = over(seen, outlineInk[m].rgb, outlineInk[m].a * line * (outlineLand[m].y > .5 ? left : 1.));
  }
  return seen;
}
vec3 mottled(vec3 under, float blotch, float amount) {
  return blotch > 0.
    ? mix(under, ${vec(BLOTCH)}, blotch * ${num(BLOTCH_MOST)} * amount)
    : mix(under, ${vec(STAIN)}, -blotch * ${num(STAIN_MOST)} * amount);
}
vec3 rgb(uint look) { return vec3(look & 255u, (look >> 8) & 255u, (look >> 16) & 255u) / 255.; }

/** How much of a line of the net lies on a place. */
float netAt(vec3 d, float px) {
  const float NET = ${num((NET_DEG * Math.PI) / 180)};
  float around = length(d.xy);
  float north = atan(d.z, around);
  float east = atan(d.y, d.x);
  float gap = abs(north) > ${num((NET_THINS_DEG * Math.PI) / 180)} ? 3. * NET : NET;
  float off = min(abs(north - NET * round(north / NET)), abs(east - gap * round(east / gap)) * around);
  return clamp(1. - off / px, 0., 1.);
}

void main() {
  vec2 q = (gl_FragCoord.xy - middle) * perPx;
  float r = length(q);
  if (r >= 1. + ${num(RING_PX)} * dpr * perPx && unrolled == 0.) {
    float away = max(0., 1. - max(0., length(q - vec2(${num(SHADOW.x)}, ${num(SHADOW.y)})) - 1.) / ${num(SHADOW.reach)});
    float share = ${num(SHADOW.share)} * away * away;
    colour = vec4(${vec(SHADE)} * share, share);
    return;
  }
  float sine = mix(sqrt(max(0., 1. - r * r)), 1., unrolled);

  // Where the px lies, and how much of the pictures it covers: seen from its neighbours
  // towards the middle, which are on the ball for sure.
  vec3 place = placeAt(q);
  int side = sideOf(place);
  vec2 at = onSide(place, side);
  vec2 inwards = vec2(q.x > 0. ? -perPx : perPx, q.y > 0. ? -perPx : perPx);
  vec2 dx = onSide(placeAt(q + vec2(inwards.x, 0.)), side) - at;
  vec2 dy = onSide(placeAt(q + vec2(0., inwards.y)), side) - at;
  vec3 look = vec3(at, side);
  float dots = sqrt(abs(dx.x * dy.y - dx.y * dy.x)) * side0;
  float level = clamp(floor(log2(dots) + .5), 0., levels - 1.);

  vec2 shoreLight = textureGrad(relief, look, dx, dy).rg * 255.;
  vec2 grain = textureGrad(paper, look, dx, dy).rg;
  float blotch = (grain.x * 255. - 128.) / 127.;
  float inland = shoreDots(shoreLight.x) * perDot / perPx;
  float soft = clamp(length(vec2(dFdx(inland), dFdy(inland))), 1., 1.3 / max(sine, .1));
  float land = clamp(inland / soft + .5, 0., 1.);

  vec3 water = vec3(0.);
  if (land < 1.) {
    float depth = clamp((textureGrad(ground, look, dx, dy).r * 255. - ${num(SHALLOW)}) / ${num(255 - SHALLOW)}, 0., 1.);
    water = mottled(mix(sea, deepSea, depth), blotch, seaMottle);
    water = over(water, ${css(INK)}, net * netAt(place, perPx));
    ${RIPPLES.map(
      ([away, ink]) =>
        `water = over(water, ${css(INK)}, ${num(ink)} * clamp((${num(RIPPLE_HALF_WIDTH)} - abs(inland + ${num(away)})) / soft + .5, 0., 1.));`,
    ).join("\n    ")}
  }

  vec3 dry = vec3(0.);
  uint own = 0u;
  /** How far the edge of what is lit is, in px. */
  float edge = 1e3;
  if (land > 0.) {
    // The sixteen dots around, unless the nearest and the corners are of one region.
    int L = int(level);
    float size = side0 / exp2(level);
    vec2 on = at * size - .5;
    ivec2 first = ivec2(floor(on)) - 1;
    vec2 part = on - vec2(first);
    ivec2 last = ivec2(int(size) - 1);
    uvec2 looks[16];
    float weight[16];
    #define REGION(i, j) (byClimate \\
      ? uint(texelFetch(ground, ivec3(clamp(first + ivec2(i, j), ivec2(0), last), side), L).r * 255. + .5) \\
      : texelFetch(province, ivec3(clamp(first + ivec2(i, j), ivec2(0), last), side), L).r)
    uint nearest = REGION(int(part.x + .5), int(part.y + .5));
    float px = exp2(level) * perDot / perPx;
    vec4 painted = vec4(0.);
    float border = 1e3;
    uint other = 0u;
    float share = 1.;
    if (nearest == REGION(0, 0) && nearest == REGION(3, 0) && nearest == REGION(0, 3) && nearest == REGION(3, 3)) {
      own = lookOf(nearest).x;
    } else {
      float all = 0.;
      uint keys[16];
      for (int k = 0; k < 16; k++) {
        ivec2 ij = ivec2(k & 3, k >> 2);
        uint region = REGION(ij.x, ij.y);
        vec2 off = vec2(ij) - part;
        float near = max(0., 1. - dot(off, off) / 4.);
        bool isSea = byClimate ? region >= ${num(SHALLOW).replace(".", "u")} : region == OPEN_SEA;
        weight[k] = isSea ? 0. : near * near;
        looks[k] = isSea ? uvec2(0xffffffffu) : lookOf(region);
        all += weight[k];
      }
      all = max(all, 1e-6);
      for (int k = 0; k < 16; k++) keys[k] = looks[k].x;
      Two two = nearestTwo(keys, weight, all);
      own = two.own;
      other = two.other;
      share = clamp(two.off * px / soft + .5, 0., 1.);
      if (((own ^ other) & ${LIT << 24}u) != 0u) edge = two.off * px;
      if (!byClimate) {
        for (int k = 0; k < 16; k++) keys[k] = looks[k].y;
        border = nearestTwo(keys, weight, all).off * px;
      }
    }

    if ((own & ${LIT << 24}u) != 0u) edge = min(edge, abs(inland));

    // The bare land, lit.
    if (isPainted) dry = ${css(LAND)};
    else {
      ivec2 corner = first + 1;
      vec2 f = part - 1.;
      #define GROUND(i, j) CLIMATE[int(texelFetch(ground, ivec3(clamp(corner + ivec2(i, j), ivec2(0), last), side), L).r * 255. + .5) & 15]
      dry = mix(mix(GROUND(0, 0), GROUND(1, 0), f.x), mix(GROUND(0, 1), GROUND(1, 1), f.x), f.y);
    }
    dry = mottled(dry, blotch, landMottle);
    if (isPainted) {
      float lit = (shoreLight.y - 128.) / ${num(LIGHT_FULL)};
      dry = lit < 0. ? mix(dry, ${vec(SHADE)}, -lit) : mix(dry, ${vec(SUNLIGHT)}, lit);
    }

    // The paint on it: thicker at its edges, thinner where the pigment is uneven or a vassal's.
    uint which = (own >> 24) & ${WHICH}u;
    float along = mod((at.x + at.y) * side0, hatchGap);
    float line = clamp((hatchLine - min(along, hatchGap - along) * .70710678 * perDot / perPx) / soft + .5, 0., 1.);
    vec4 bits = vec4(which & 1u, (which >> 1) & 1u, (which >> 2) & 1u, (which >> 3) & 1u);
    float small = log2(dots) - 1.;
    vec4 close = abs(textureLod(nearby, look, small + reaches.x) - bits);
    vec4 far = abs(textureLod(nearby, look, small + reaches.y) - bits);
    float bare = 1.;
    for (int k = 0; k < 4; k++) bare *= 1. - rims[k].y * clamp((rims[k].x - inland) / soft + .5, 0., 1.);
    bare *= 1. - gathers.x * min(1., 2. * max(max(close.x, close.y), max(close.z, close.w)));
    bare *= 1. - gathers.y * min(1., 2. * max(max(far.x, far.y), max(far.z, far.w)));
    float left = 1. - uneven * grain.y;
    #define PAINTED(look) ((((look) >> 24) & ${WHICH}u) == 0u ? dry : mix(dry, rgb(look), \\
      left * (1. - bare * (1. - wash * (((look) & ${HATCHED << 24}u) == 0u ? 1. : 1. - ${num(HATCH_THINNER)} * line)))))
    vec3 inOwn = PAINTED(own);
    dry = share < 1. ? mix(PAINTED(other), inOwn, share) : inOwn;
    for (int k = 0; k < 2; k++) dry = over(dry, pen[k].rgb, pen[k].a * clamp((penWidth[k] - border) / soft + .5, 0., 1.));
  }

  vec3 seen = mix(water, dry, land);
  seen = over(seen, ${css(INK)}, clamp((coast / 2. - abs(inland)) / soft + .5, 0., 1.));
  if (isLit) {
    bool stands = land > .5 && (own & ${LIT << 24}u) != 0u;
    vec3 thin = isPainted ? ${css(PAINTED_LAND)} : ${css(PAPER)};
    seen = stands ? mix(seen, litInk.rgb, litInk.a) : mix(seen, mix(sea, thin, land), ${num(VEIL_ALPHA)});
    seen = over(seen, litEdge, land * clamp((${num(LIT_EDGE_WIDTH / 2)} * dpr - edge) / soft + .5, 0., 1.));
  }
  if (outlines > 0 && inland > -outlineWidth - soft)
    seen = outlined(seen, at, side, dots, inland, soft, land);
  seen = min(vec3(1.), seen * mix(ballLight(q, sine), 1., unrolled));
  if (unrolled > 0.) { colour = vec4(seen, 1.); return; }
  // A thin line runs round the ball, half of it on the page.
  float ring = ${num(RING_INK)} * clamp(${num(RING_PX / 2)} * dpr - abs(r - 1.) / perPx + .5, 0., 1.);
  float cover = clamp((1. - r) / perPx + .5, 0., 1.);
  float under = ${num(SHADOW.share)};
  vec4 all = mix(vec4(${vec(SHADE)} * under, under), vec4(seen, 1.), cover);
  colour = mix(all, vec4(${css(INK)}, 1.), ring);
}`;

/** So many corners has the ribbon that a piece of a line is, as a strip of triangles. */
export const RIBBON = 4;

/** The points of the lines as the ribbons ask for them: two of its own, and one before and after. */
export const LINE_POINTS = ["before", "from", "to", "after"] as const;

/** What the lines of a pass are: rivers, all ways, or only those that are picked by a mark. */
export const RIVERS = 0;
export const WAYS = 1;
export const PICKED = 2;

export const LINE = `${HEAD}${BALL_LIGHT}
// Where a point is on the unit sphere and how far along its line, the line, and one number more.
${LINE_POINTS.map((name, k) => `layout(location = ${2 * k}) in vec4 ${name};\nlayout(location = ${2 * k + 1}) in vec2 ${name}Of;`).join("\n")}

uniform usampler2D ways;
uniform int pass;
/** For the ways that are picked: the bits of the marks that pick one, the ink and the width. */
uniform int picks;
uniform vec4 pickInk;
uniform float pickWidth;
/** Half the picture, in px. */
uniform vec2 middle;
uniform float perPx;
uniform float dpr;
uniform mat3 ball;
uniform mat3 sheet;
uniform vec2 onSheet;
uniform float unrolled;
uniform vec4 riverInk;
uniform vec2 riverWidths;
/** How much of the lines is left under the veil. */
uniform float left;

/** How far beside the line, and along it, a px lies, in px. */
out float off;
out float along;
flat out float halfWidth;
/** From dot to dot where the line is dotted, else 0. */
flat out float gap;
flat out vec4 ink;

/** Where a place is seen, in px from the middle of the view, and how much it faces the reader. */
vec3 seen(vec3 place) {
  vec3 q = place * ball;
  vec2 at = q.xy;
  if (unrolled > 0.) {
    vec3 s = place * sheet;
    float out_ = length(s.xy);
    vec2 flat_ = s.xy * (out_ < 1e-6 ? 1. : atan(out_, s.z) / out_) - onSheet;
    at = mix(at, flat_, unrolled);
  }
  return vec3(at / perPx, mix(q.z, 1., unrolled));
}

void main() {
  gl_Position = vec4(2., 2., 0., 1.);
  if (fromOf.x != toOf.x) return;
  float width;
  gap = 0.;
  if (pass == ${RIVERS}) {
    ink = riverInk;
    width = mix(riverWidths.x, riverWidths.y, fromOf.y) * dpr;
  } else {
    int way = int(fromOf.x);
    uvec2 look = texelFetch(ways, ivec2(way & 255, way >> 8), 0).rg;
    if (pass == ${PICKED} ? (int(look.y) & picks) == 0 : (look.x >> 24) == 0u) return;
    ink = vec4(look.x & 255u, (look.x >> 8) & 255u, (look.x >> 16) & 255u, look.x >> 24) / 255.;
    width = float(look.y & 255u) / ${num(WIDTH_PARTS)} * dpr;
    if (pass == ${PICKED}) { ink = pickInk; width = pickWidth * dpr; }
    else if (toOf.y > .5) {
      // The dots stay where they are on the ground until the view is twice as close.
      gap = ${num(SHIP_DOT + SHIP_GAP)} * dpr + width;
      gap = exp2(floor(log2(gap * perPx) + .5)) / perPx;
    }
  }
  vec3 a = seen(from.xyz);
  vec3 b = seen(to.xyz);
  vec2 way = b.xy - a.xy;
  float far = length(way);
  if (min(a.z, b.z) <= 0. || far < 1e-3) return;
  way /= far;

  // Two pieces of a line meet in one edge, halfway between their directions.
  bool isEnd = gl_VertexID > 1;
  float side = (gl_VertexID & 1) == 0 ? -1. : 1.;
  vec2 other = way;
  if ((isEnd ? afterOf.x : beforeOf.x) == fromOf.x) {
    vec2 on = isEnd ? seen(after.xyz).xy - b.xy : a.xy - seen(before.xyz).xy;
    float gone = length(on);
    if (gone > 1e-3) other = on / gone;
  }
  vec2 across = vec2(-way.y, way.x);
  vec2 corner = across + vec2(-other.y, other.x);
  corner = dot(corner, corner) < .1 ? across : normalize(corner);
  halfWidth = width / 2.;
  float reach = side * (max(halfWidth, .5) + .5) / max(.5, dot(corner, across));
  vec3 end = isEnd ? b : a;
  off = reach * dot(corner, across);
  along = (isEnd ? to.w : from.w) / perPx + dot(corner, way) * reach;
  float light = mix(ballLight(end.xy * perPx, max(0., end.z)), 1., unrolled);
  ink.rgb *= light;
  ink.a *= smoothstep(0., .1, min(a.z, b.z)) * (pass == ${PICKED} ? 1. : left);
  gl_Position = vec4((end.xy + corner * reach) / middle, 0., 1.);
}`;

export const LINE_INK = `${HEAD}
in float off;
in float along;
flat in float halfWidth;
flat in float gap;
flat in vec4 ink;
out vec4 colour;
void main() {
  float away = abs(off);
  if (gap > 0.) away = length(vec2(max(0., abs(mod(along, gap) - gap / 2.) - .5), off));
  // A line thinner than a px is as much paler.
  float share = min(1., 2. * halfWidth) * clamp(max(halfWidth, .5) + .5 - away, 0., 1.);
  colour = vec4(ink.rgb, 1.) * ink.a * share;
}`;
