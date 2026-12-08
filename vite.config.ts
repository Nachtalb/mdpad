import { defineConfig } from "vite";
import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  clearScreen: false,
  define: { __VERSION__: JSON.stringify(pkg.version) },
  build: { target: "es2022", chunkSizeWarningLimit: 4000 },
});
