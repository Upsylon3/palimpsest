import type { Viewport } from "../map/camera.js";
import { RIVER_INK } from "../map/atlas/palette.js";
import { DASH_GAP, OUTLINE_WIDTH } from "../map/highlight/ink.js";
import { HATCH_GAP, HATCH_LINE, VEIL_ALPHA } from "../map/overlay/palette.js";
import {
  NO_COLOURS,
  REGION_BYTES,
  WAY_BYTES,
  type GlobeColours,
  type MarkedLands,
} from "./colours.js";
import { dotAngle, type GlobeFaces } from "./faces.js";
import type { GlobeCamera } from "./globe-camera.js";
import {
  GLOBE,
  LINE,
  LINE_INK,
  LINE_POINTS,
  PICKED,
  RIBBON,
  RIVERS,
  WAYS,
  WHICH_COLOUR,
  WHOLE,
} from "./globe-shader.js";
import { pickedWays } from "./canvas-lines.js";
import { POINT_NUMBERS, riverPoints } from "./lines.js";
import {
  CLOSE_PX,
  FAR_PX,
  gazeOf,
  paintsOf,
  rgbOf,
  riverWidths,
  type GlobeLook,
  type Rgb,
} from "./look.js";
import type { GlobePainter } from "./painter.js";

/** The pictures that the shader reads, by the unit of the card that holds them. */
const PICTURES = ["province", "relief", "ground", "paper", "nearby"] as const;
/** and the tables: they have so many bytes for a look. */
const TABLES = { table: REGION_BYTES, ways: WAY_BYTES, marks: 1 } as const;
type Table = keyof typeof TABLES;
type Unit = (typeof PICTURES)[number] | Table;
const UNITS: readonly Unit[] = [...PICTURES, "table", "ways", "marks"];

/** So many looks stand in a row of a table: a power of 2, as the shaders have it. */
const TABLE_ROW = 256;

/** Draws the globe with the graphics card. Null where a page cannot use one, or only a slow stand-in. */
export function createGlPainter(canvas: HTMLCanvasElement, faces: GlobeFaces): GlobePainter | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: false,
    depth: false,
    failIfMajorPerformanceCaveat: true,
    powerPreference: "high-performance",
  });
  if (gl === null) return null;
  let card = new Card(gl, faces);
  let colours = NO_COLOURS;
  let last: (() => void) | null = null;
  // The card may let go of all it holds, when a laptop wakes up or a driver starts again.
  const onLost = (e: Event): void => e.preventDefault();
  const onRestored = (): void => {
    card = new Card(gl, faces);
    card.colour(colours);
    last?.();
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  return {
    colour(next) {
      colours = next;
      card.colour(next);
    },
    draw(camera, vp, look) {
      last = () => card.draw(camera, vp, look);
      last();
    },
    dispose() {
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      card.empty();
    },
  };
}

/** What lies on the graphics card, until it is lost. */
class Card {
  private readonly globe: Program;
  private readonly which: Program;
  private readonly line: Program;
  /** The points of the lines, as those of the rivers and those of the ways ask for them. */
  private readonly points: WebGLBuffer;
  private readonly rivers: WebGLVertexArrayObject;
  private readonly ways: WebGLVertexArrayObject;
  private colours: GlobeColours = NO_COLOURS;
  private readonly textures = new Map<Unit, WebGLTexture>();
  private readonly buffer: WebGLFramebuffer;
  private readonly nearbyLevel: number;
  /** Whether the picture of the colours nearby is that of the table, by province or by climate. */
  private nearbyIs: "old" | "province" | "climate" = "old";
  private regions = 0;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly faces: GlobeFaces,
  ) {
    this.globe = new Program(gl, WHOLE, GLOBE);
    this.which = new Program(gl, WHOLE, WHICH_COLOUR);
    this.line = new Program(gl, LINE, LINE_INK);
    this.buffer = gl.createFramebuffer();
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const { levels, paper } = faces;
    const first = levels[0]!;
    const whole = levels.length;

    this.picture("province", whole, gl.R16UI, first.size, false);
    this.picture("relief", whole, gl.RG8, first.size, true);
    this.picture("ground", whole, gl.R8, first.size, true);
    const sharp = gl.getExtension("EXT_texture_filter_anisotropic");
    levels.forEach(({ size, province, ground, shore, light }, n) => {
      const relief = new Uint8Array(2 * size * size);
      for (let side = 0; side < 6; side++) {
        const dots = size * size;
        const from = side * dots;
        const put = (unit: Unit, format: number, type: number, data: ArrayBufferView): void => {
          this.use(unit);
          gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, n, 0, 0, side, size, size, 1, format, type, data);
        };
        put("province", gl.RED_INTEGER, gl.UNSIGNED_SHORT, province.subarray(from, from + dots));
        put("ground", gl.RED, gl.UNSIGNED_BYTE, ground.subarray(from, from + dots));
        for (let i = 0; i < dots; i++) {
          relief[2 * i] = shore[from + i]!;
          relief[2 * i + 1] = light[from + i]!;
        }
        put("relief", gl.RG, gl.UNSIGNED_BYTE, relief);
      }
    });
    if (sharp !== null) {
      this.use("relief");
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    }

    this.picture("paper", 1 + Math.log2(paper.rim / 2), gl.RG8, paper.size, true);
    gl.texSubImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      0,
      0,
      0,
      paper.size,
      paper.size,
      6,
      gl.RG,
      gl.UNSIGNED_BYTE,
      paper.grain,
    );
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);

    // The colours nearby are painted from the second level, where there is one.
    this.nearbyLevel = Math.min(1, whole - 1);
    this.picture(
      "nearby",
      whole - this.nearbyLevel,
      gl.RGBA8,
      levels[this.nearbyLevel]!.size,
      true,
    );

    for (const unit of Object.keys(TABLES) as Table[]) {
      this.use(unit);
      for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
        gl.texParameteri(gl.TEXTURE_2D, filter, gl.NEAREST);
      this.fillTable(unit, new Uint8Array(0));
    }

    // One point of no line stands before all others, and two after them.
    const { points, riverEnds } = faces.lines;
    const padded = new Float32Array(points.length + 3 * POINT_NUMBERS).fill(NaN);
    padded.set(points, POINT_NUMBERS);
    this.points = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.points);
    gl.bufferData(gl.ARRAY_BUFFER, padded, gl.STATIC_DRAW);
    this.rivers = this.ribbons(0);
    this.ways = this.ribbons(riverEnds.at(-1) ?? 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  colour(next: GlobeColours): void {
    const { colours } = this;
    this.colours = next;
    if (next.regions !== colours.regions) {
      this.regions = next.regions.length / REGION_BYTES;
      this.fillTable("table", next.regions);
      this.nearbyIs = "old";
    }
    if (next.ways !== null && next.ways !== colours.ways) this.fillTable("ways", next.ways);
    if (next.lands !== null && next.lands !== colours.lands) this.fillTable("marks", next.lands.of);
  }

  draw(camera: GlobeCamera, vp: Viewport, look: GlobeLook): void {
    const { gl, faces, globe } = this;
    if (gl.isContextLost()) return;
    const byClimate = look.kind === "land";
    this.paintNearby(byClimate);

    const { canvas } = gl;
    const [wide, high] = [vp.widthCss * vp.dpr, vp.heightCss * vp.dpr];
    // One that is as large already, but for what a browser rounds, is as sharp as it can be.
    if (Math.abs(canvas.width - wide) > 1) canvas.width = Math.round(wide);
    if (Math.abs(canvas.height - high) > 1) canvas.height = Math.round(high);
    const { width, height } = canvas;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    globe.use();
    this.fill(globe, byClimate);

    const first = faces.levels[0]!;
    const gaze = gazeOf(camera, vp, faces.radius, look.under);
    const dotsPerPx = gaze.perPx / dotAngle(first);
    globe.numbers("middle", width / 2, height / 2);
    globe.numbers("perPx", gaze.perPx);
    globe.numbers("perDot", dotAngle(first));
    globe.numbers("side0", first.size);
    globe.numbers("levels", faces.levels.length);
    globe.numbers("dpr", vp.dpr);
    globe.columns("ball", gaze.right, gaze.up, gaze.at);
    globe.columns("sheet", gaze.east, gaze.north, gaze.middle);
    globe.numbers("onSheet", gaze.x, gaze.y);
    globe.numbers("unrolled", gaze.flat);

    const paints = paintsOf(look);
    const colour = (rgb: Rgb): Rgb => rgb.map((v) => v / 255) as never;
    globe.whole("isPainted", paints.isPainted ? 1 : 0);
    globe.whole("isLit", paints.lit === null ? 0 : 1);
    if (paints.lit !== null) {
      globe.numbers("litInk", ...colour(paints.lit.rgb), paints.lit.share);
      globe.numbers("litEdge", ...colour(paints.lit.edge));
    }
    globe.numbers("sea", ...colour(paints.sea));
    globe.numbers("deepSea", ...colour(paints.deepSea));
    globe.numbers("net", paints.net);
    globe.numbers("seaMottle", paints.seaMottle);
    globe.numbers("landMottle", paints.landMottle);
    globe.numbers("coast", paints.coast);
    globe.numbers("wash", paints.wash?.alpha ?? 0);
    globe.numbers("uneven", paints.wash?.uneven ?? 0);
    for (let k = 0; k < 4; k++) {
      const [width, share] = paints.rims[k] ?? [0, 0];
      globe.numbers(`rims[${k}]`, width * vp.dpr, share);
    }
    globe.numbers("gathers", paints.close, paints.far);
    globe.numbers("reaches", Math.log2(CLOSE_PX * vp.dpr), Math.log2(FAR_PX * vp.dpr));
    for (let k = 0; k < 2; k++) {
      const pen = paints.borders[k];
      const ink = colour(rgbOf(pen?.colour ?? "rgb(0,0,0)"));
      globe.numbers(`pen[${k}]`, ...ink, pen?.alpha ?? 0);
      globe.numbers(`penWidth[${k}]`, ((pen?.width ?? 0) * vp.dpr) / 2);
    }
    globe.numbers("hatchGap", 2 ** Math.round(Math.log2(HATCH_GAP * vp.dpr * dotsPerPx)));
    globe.numbers("hatchLine", (HATCH_LINE * vp.dpr) / 2);
    this.tellOutlines(this.colours.lands, vp.dpr, dotsPerPx);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // The lines, over the paint.
    const { line } = this;
    const { points, riverEnds } = faces.lines;
    line.use();
    line.whole("ways", UNITS.indexOf("ways"));
    line.numbers("middle", width / 2, height / 2);
    line.numbers("perPx", gaze.perPx);
    line.numbers("dpr", vp.dpr);
    line.columns("ball", gaze.right, gaze.up, gaze.at);
    line.columns("sheet", gaze.east, gaze.north, gaze.middle);
    line.numbers("onSheet", gaze.x, gaze.y);
    line.numbers("unrolled", gaze.flat);
    line.numbers("riverInk", ...colour(rgbOf(RIVER_INK)), paints.rivers);
    line.numbers("riverWidths", ...riverWidths(camera.kmPerPx));
    line.numbers("left", paints.lit === null ? 1 : 1 - VEIL_ALPHA);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const strike = (pass: number, of: WebGLVertexArrayObject, count: number): void => {
      line.whole("pass", pass);
      gl.bindVertexArray(of);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, RIBBON, count);
    };
    strike(RIVERS, this.rivers, riverPoints(faces.lines, camera.kmPerPx));
    if (this.colours.ways !== null) {
      const count = points.length / POINT_NUMBERS - (riverEnds.at(-1) ?? 0);
      strike(WAYS, this.ways, count);
      for (const { bits, rgb, ink, width } of pickedWays(paints, this.colours.wayInks)) {
        line.whole("picks", bits);
        line.numbers("pickInk", ...colour(rgb), ink);
        line.numbers("pickWidth", width);
        strike(PICKED, this.ways, count);
      }
    }
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  }

  empty(): void {
    const { gl } = this;
    for (const texture of this.textures.values()) gl.deleteTexture(texture);
    gl.deleteFramebuffer(this.buffer);
    gl.deleteBuffer(this.points);
    gl.deleteVertexArray(this.rivers);
    gl.deleteVertexArray(this.ways);
    this.globe.empty();
    this.which.empty();
    this.line.empty();
  }

  /** Reads a ribbon for each point from number `first` on, and three points around it. */
  private ribbons(first: number): WebGLVertexArrayObject {
    const { gl } = this;
    const array = gl.createVertexArray();
    gl.bindVertexArray(array);
    const { BYTES_PER_ELEMENT: size } = Float32Array;
    const stride = POINT_NUMBERS * size;
    LINE_POINTS.forEach((_, k) => {
      const at = (first + k) * stride;
      gl.vertexAttribPointer(2 * k, 4, gl.FLOAT, false, stride, at);
      gl.vertexAttribPointer(2 * k + 1, 2, gl.FLOAT, false, stride, at + 4 * size);
      for (const place of [2 * k, 2 * k + 1]) {
        gl.enableVertexAttribArray(place);
        gl.vertexAttribDivisor(place, 1);
      }
    });
    gl.bindVertexArray(null);
    return array;
  }

  /** Tells the globe which lands have an outline. */
  private tellOutlines(lands: MarkedLands | null, dpr: number, dotsPerPx: number): void {
    const { globe } = this;
    globe.whole("outlines", lands?.outlines.length ?? 0);
    if (lands === null) return;
    globe.numbers("outlineWidth", (OUTLINE_WIDTH * dpr) / 2);
    globe.numbers("dashGap", 2 ** Math.round(Math.log2(DASH_GAP * dpr * dotsPerPx)));
    lands.outlines.forEach(({ rgb, ink, wash, dashed }, k) => {
      const [r, g, b] = rgb;
      globe.numbers(`outlineInk[${k}]`, r / 255, g / 255, b / 255, ink);
      globe.numbers(`outlineLand[${k}]`, wash, dashed ? 1 : 0);
    });
  }

  /** Writes a table, one or two numbers a look. */
  private fillTable(unit: Table, table: Uint8Array): void {
    const { gl } = this;
    const bytes = TABLES[unit];
    const rows = Math.max(1, Math.ceil(table.length / bytes / TABLE_ROW));
    const whole = new Uint8Array(bytes * TABLE_ROW * rows);
    whole.set(table);
    this.use(unit);
    const [all, format, type, data] =
      bytes === 1
        ? ([gl.R8UI, gl.RED_INTEGER, gl.UNSIGNED_BYTE, whole] as const)
        : ([gl.RG32UI, gl.RG_INTEGER, gl.UNSIGNED_INT, new Uint32Array(whole.buffer)] as const);
    gl.texImage2D(gl.TEXTURE_2D, 0, all, TABLE_ROW, rows, 0, format, type, data);
  }

  /** Paints which colour each dot of the cube has, and the same from ever farther away. */
  private paintNearby(byClimate: boolean): void {
    const now = byClimate ? "climate" : "province";
    if (this.nearbyIs === now) return;
    this.nearbyIs = now;
    const { gl, which, nearbyLevel } = this;
    const { size } = this.faces.levels[nearbyLevel]!;
    which.use();
    this.fill(which, byClimate);
    which.whole("level", nearbyLevel);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.buffer);
    gl.viewport(0, 0, size, size);
    const texture = this.textures.get("nearby")!;
    // The picture that is painted must not be one that could be read.
    this.use("nearby");
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, null);
    for (let side = 0; side < 6; side++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture, 0, side);
      which.whole("side", side);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.use("nearby");
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }

  /** Tells a program where the pictures are. */
  private fill(program: Program, byClimate: boolean): void {
    UNITS.forEach((unit, k) => program.whole(unit, k));
    program.whole("regions", this.regions);
    program.whole("byClimate", byClimate ? 1 : 0);
  }

  /** Makes room for six pictures and the smaller ones after them. */
  private picture(
    unit: Unit,
    levels: number,
    format: number,
    size: number,
    isSmooth: boolean,
  ): void {
    const { gl } = this;
    this.use(unit);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, format, size, size, 6);
    const set = (key: number, value: number): void =>
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, key, value);
    set(gl.TEXTURE_MIN_FILTER, isSmooth ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST_MIPMAP_NEAREST);
    set(gl.TEXTURE_MAG_FILTER, isSmooth ? gl.LINEAR : gl.NEAREST);
    set(gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    set(gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** Turns to one of the pictures, and makes it when there is none yet. */
  private use(unit: Unit): void {
    const { gl } = this;
    let texture = this.textures.get(unit);
    if (texture === undefined) this.textures.set(unit, (texture = gl.createTexture()));
    gl.activeTexture(gl.TEXTURE0 + UNITS.indexOf(unit));
    gl.bindTexture(unit in TABLES ? gl.TEXTURE_2D : gl.TEXTURE_2D_ARRAY, texture);
  }
}

/** A program on the card, and the places of the numbers that it asks for. */
class Program {
  private readonly program: WebGLProgram;
  private readonly places = new Map<string, WebGLUniformLocation | null>();

  constructor(
    private readonly gl: WebGL2RenderingContext,
    vertices: string,
    pixels: string,
  ) {
    this.program = gl.createProgram();
    for (const [kind, source] of [
      [gl.VERTEX_SHADER, vertices],
      [gl.FRAGMENT_SHADER, pixels],
    ] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(this.program, shader);
      // It goes with the program.
      gl.deleteShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost())
        throw new Error(`The globe cannot be drawn: ${gl.getShaderInfoLog(shader)}`);
    }
    gl.linkProgram(this.program);
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(`The globe cannot be drawn: ${gl.getProgramInfoLog(this.program)}`);
  }

  use(): void {
    this.gl.useProgram(this.program);
  }

  numbers(name: string, ...v: number[]): void {
    const { gl } = this;
    const at = this.place(name);
    if (v.length === 1) gl.uniform1f(at, v[0]!);
    else if (v.length === 2) gl.uniform2f(at, v[0]!, v[1]!);
    else if (v.length === 3) gl.uniform3f(at, v[0]!, v[1]!, v[2]!);
    else gl.uniform4f(at, v[0]!, v[1]!, v[2]!, v[3]!);
  }

  whole(name: string, v: number): void {
    this.gl.uniform1i(this.place(name), v);
  }

  columns(name: string, ...axes: readonly { x: number; y: number; z: number }[]): void {
    const all = axes.flatMap(({ x, y, z }) => [x, y, z]);
    this.gl.uniformMatrix3fv(this.place(name), false, all);
  }

  empty(): void {
    this.gl.deleteProgram(this.program);
  }

  private place(name: string): WebGLUniformLocation | null {
    let at = this.places.get(name);
    if (at === undefined) {
      at = this.gl.getUniformLocation(this.program, name);
      this.places.set(name, at);
    }
    return at;
  }
}
