import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));

// `--mode e2e` is the build the end-to-end tests serve. It adds the test harness page and goes
// to its own folder, so the production build (`dist`) never contains the harness.
export default defineConfig(({ mode }) => {
  const e2e = mode === "e2e";
  return {
    base: "/palimpsest/",
    plugins: [react()],
    build: {
      outDir: e2e ? "dist-e2e" : "dist",
      rollupOptions: {
        input: e2e
          ? { index: here("index.html"), harness: here("test-harness.html") }
          : { index: here("index.html") },
      },
    },
  };
});
