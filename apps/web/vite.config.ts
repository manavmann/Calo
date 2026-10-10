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
    // Off, so a CORS preflight reaches the API like any other request. Left
    // on, Vite answers preflights itself, without the headers the API sends
    // the extension, and the browser blocks the extension's calls.
    cors: false,
    proxy: { "/api": api, "/f": api },
  },
});
