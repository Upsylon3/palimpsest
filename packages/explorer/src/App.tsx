import type { World, WorldSettingsInput } from "@palimpsest/core";
import { useMemo, useState } from "react";
import type { AtlasScene } from "./map/atlas/scene.js";
import { MapView } from "./map/MapView.js";
import { createStubDrawTile } from "./map/stubTile.js";
import { GenerationScreen } from "./ui/GenerationScreen.js";
import { StartScreen } from "./ui/StartScreen.js";
import "./styles/app.css";

type Screen =
  | { name: "start" }
  | { name: "generating"; input: WorldSettingsInput }
  | { name: "ready"; world: World; scene: AtlasScene | null };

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
    return <ReadyScreen world={screen.world} onNewWorld={toStart} />;
  }
  return <StartScreen onStart={(input) => setScreen({ name: "generating", input })} />;
}

function ReadyScreen({ world, onNewWorld }: { world: World; onNewWorld: () => void }) {
  const mesh = world.geography.mesh;
  const drawTile = useMemo(
    () => createStubDrawTile(mesh, world.geography.isLand),
    [mesh, world.geography.isLand],
  );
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
