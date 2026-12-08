import type { World, WorldSettingsInput } from "@palimpsest/core";
import { useMemo, useState } from "react";
import { createPaperPattern } from "./map/atlas/paper.js";
import { renderTile } from "./map/atlas/render-tile.js";
import type { AtlasScene } from "./map/atlas/scene.js";
import { MapView } from "./map/MapView.js";
import type { TileKey } from "./map/tiles.js";
import { GenerationScreen } from "./ui/GenerationScreen.js";
import { StartScreen } from "./ui/StartScreen.js";
import "./styles/app.css";

type Screen =
  | { name: "start" }
  | { name: "generating"; input: WorldSettingsInput }
  | { name: "ready"; world: World; scene: AtlasScene };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: "start" });
  const toStart = (): void => setScreen({ name: "start" });

  if (screen.name === "generating") {
    return (
      <GenerationScreen
        input={screen.input}
        onCancel={toStart}
        onDone={({ world, scene }) => setScreen({ name: "ready", world, scene })}
      />
    );
  }
  if (screen.name === "ready") {
    return <ReadyScreen world={screen.world} scene={screen.scene} onNewWorld={toStart} />;
  }
  return <StartScreen onStart={(input) => setScreen({ name: "generating", input })} />;
}

function ReadyScreen({
  world,
  scene,
  onNewWorld,
}: {
  world: World;
  scene: AtlasScene;
  onNewWorld: () => void;
}) {
  const mesh = world.geography.mesh;
  const drawTile = useMemo(() => {
    const paper = createPaperPattern(document.createElement("canvas").getContext("2d")!);
    return (ctx: CanvasRenderingContext2D, key: TileKey): void =>
      renderTile(ctx, scene, world, key, paper);
  }, [scene, world]);
  const size = useMemo(() => ({ width: mesh.width, height: mesh.height }), [mesh]);
  return (
    <main className="map-screen">
      <MapView world={size} drawTile={drawTile} />
      <button type="button" className="quiet" onClick={onNewWorld}>
        New world
      </button>
    </main>
  );
}
