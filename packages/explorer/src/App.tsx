import type { World, WorldSettingsInput } from "@palimpsest/core";
import { useState } from "react";
import type { AtlasScene } from "./map/atlas/scene.js";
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
    const { world } = screen;
    return (
      <main className="screen ready">
        <h1>Palimpsest</h1>
        <p className="lede">
          The world of seed <code>{world.settings.seed}</code> is ready:{" "}
          {world.geography.landmasses.length} lands and {world.geography.waterBodies.length} waters.
        </p>
        <button type="button" className="primary" onClick={toStart}>
          New world
        </button>
      </main>
    );
  }
  return <StartScreen onStart={(input) => setScreen({ name: "generating", input })} />;
}
