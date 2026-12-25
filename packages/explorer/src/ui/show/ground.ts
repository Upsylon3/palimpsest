import type { LevelView } from "../../map/atlas/level-view.js";
import {
  RIVER_INK,
  RIVER_WIDTH_MAX,
  RIVER_WIDTH_MIN,
  TILE_MARGIN,
} from "../../map/atlas/palette.js";
import type { AtlasScene } from "../../map/atlas/scene.js";
import { renderBareTile } from "../../map/atlas/render-tile.js";
import { TILE_SIZE, tileSizeKm, type TileKey, type TileLook } from "../../map/tiles.js";
import { layer, type Place } from "./place.js";

/** The part of the canvas that the world and the water-lines around it take. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function boxOf({ size, scale, left, top, basePx, width, height }: Place): Box {
  const margin = TILE_MARGIN * basePx;
  const x = Math.max(0, Math.floor(left - margin));
  const y = Math.max(0, Math.floor(top - margin));
  return {
    x,
    y,
    width: Math.min(width, Math.ceil(left + size.width * scale + margin)) - x,
    height: Math.min(height, Math.ceil(top + size.height * scale + margin)) - y,
  };
}

/** The land as the finished map has it, on two layers as large as the box: its ground, its ink. */
export class Ground {
  readonly ground: CanvasRenderingContext2D;
  readonly ink: CanvasRenderingContext2D;
  private readonly todo: TileKey[] = [];
  private readonly groundTile = layer(TILE_SIZE, TILE_SIZE);
  private readonly inkTile = layer(TILE_SIZE, TILE_SIZE);
  /** How far along their courses the rivers are drawn, 0 to 1. */
  private rivers = 0;

  constructor(
    private readonly view: LevelView,
    private readonly land: Pick<AtlasScene, "heights" | "climate">,
    private readonly look: TileLook,
    private readonly place: Place,
    private readonly box: Box,
  ) {
    this.ground = layer(box.width, box.height);
    this.ink = layer(box.width, box.height);
    const { size, scale, left, top, level: z } = place;
    const side = tileSizeKm(z, size) * scale;
    const first = (at: number, corner: number): number => Math.floor((at - corner) / side);
    for (let ty = first(box.y, top); ty * side + top < box.y + box.height; ty++) {
      for (let tx = first(box.x, left); tx * side + left < box.x + box.width; tx++) {
        this.todo.push({ z, tx, ty });
      }
    }
  }

  get isReady(): boolean {
    return this.todo.length === 0;
  }

  /** Draws one tile more. */
  step(paper: CanvasPattern): void {
    const key = this.todo.shift();
    if (!key) return;
    const { size, scale, left, top } = this.place;
    const { groundTile, inkTile, view, land, look } = this;
    renderBareTile(groundTile, inkTile, view, land, size, key, paper, look);
    // Rounded outwards to whole pixels, as the map does it, so no seam shows.
    const side = tileSizeKm(key.z, size) * scale;
    const x = Math.floor(left + key.tx * side) - this.box.x;
    const y = Math.floor(top + key.ty * side) - this.box.y;
    const width = Math.ceil(left + (key.tx + 1) * side) - this.box.x - x;
    const height = Math.ceil(top + (key.ty + 1) * side) - this.box.y - y;
    this.ground.drawImage(this.groundTile.canvas, x, y, width, height);
    this.ink.drawImage(this.inkTile.canvas, x, y, width, height);
  }

  /** Lets the rivers run on to `to` of their courses, 0 to 1, from the springs down. */
  runRivers(to: number): void {
    const from = this.rivers;
    if (to <= from) return;
    this.rivers = to;
    const { ink } = this;
    const { scale, left, top, basePx } = this.place;
    ink.strokeStyle = RIVER_INK;
    ink.lineCap = "round";
    ink.lineJoin = "round";
    for (const { points, widths } of this.view.rivers) {
      const last = widths.length - 1;
      const end = Math.round(to * last);
      const start = Math.round(from * last);
      if (end <= start) continue;
      ink.beginPath();
      for (let i = start; i <= end; i++) {
        const x = left + points[2 * i]! * scale - this.box.x;
        const y = top + points[2 * i + 1]! * scale - this.box.y;
        if (i === start) ink.moveTo(x, y);
        else ink.lineTo(x, y);
      }
      const wide = RIVER_WIDTH_MIN + (RIVER_WIDTH_MAX - RIVER_WIDTH_MIN) * widths[end]!;
      ink.lineWidth = wide * basePx;
      ink.stroke();
    }
  }
}
