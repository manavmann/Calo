import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

// The API's paths go through to it, so in development the app and the API
// share an origin, as they do in production (where the API serves the built
// app): the session cookie, OAuth redirects and feed URLs work the same way.
const api = "http://localhost:3000";

export default defineConfig({
  plugins: [tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: { "/api": api, "/f": api },
  },
});
