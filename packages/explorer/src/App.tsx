import type { World, WorldSettingsInput } from "@palimpsest/core";
import { useState } from "react";
import type { AtlasScene } from "./map/atlas/scene.js";
import { GenerationScreen } from "./ui/GenerationScreen.js";
import { MapScreen } from "./ui/MapScreen.js";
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
    return <MapScreen world={screen.world} scene={screen.scene} onNewWorld={toStart} />;
  }
  return <StartScreen onStart={(input) => setScreen({ name: "generating", input })} />;
}
