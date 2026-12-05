export interface Polyline {
  points: Float64Array;
  closed: boolean;
} // x0,y0,x1,y1… in km
export interface RiverLine {
  points: Float64Array;
  widths: Float32Array;
} // widths 0..1 per vertex (√discharge normalised)
export type GlyphKind = "mountain" | "hill" | "broadleaf" | "conifer" | "marsh" | "dunes" | "ice";
export interface Glyph {
  kind: GlyphKind;
  x: number;
  y: number;
  size: number;
  rank: number;
} // size 0..1; rank 0..1
export interface AtlasScene {
  coastlines: Polyline[];
  lakeShores: Polyline[];
  rivers: RiverLine[];
  glyphs: Glyph[];
} // glyphs stays [] until Task 17
