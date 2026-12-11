import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  // Keep built assets beside index.html when served from a subdirectory.
  base: "./",
  plugins: [react()],
  worker: { format: "es" },
});
