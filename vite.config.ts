import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const api = `http://127.0.0.1:${process.env.PORT ?? 3001}`;

export default defineConfig({
  root: "web",
  // The Player loads the reel's static files (logo, sounds) the way the renderer does: from public/.
  publicDir: "../public",
  plugins: [react()],
  server: {
    port: 3000,
    strictPort: true,
    proxy: { "/api": api, "/out": api, "/uploads": api },
  },
});
