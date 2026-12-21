import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  optimizeDeps: { entries: ["index.html"] },
  // Le rendu PDF tourne dans un worker module (features/pdf/pdf.worker.ts).
  worker: { format: "es" },
  server: { port: 5174 },
});
