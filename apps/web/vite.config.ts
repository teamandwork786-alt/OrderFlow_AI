import { defineConfig, type PluginOption } from "vite";
import { VitePWA } from "vite-plugin-pwa";

/**
 * The service worker (Slice 2C, FR-07) caches only the static app shell: the
 * built HTML, scripts and styles. It has no runtime caching rule, so an API
 * response, a customer page or a photo is never stored by it. Order data for
 * offline use lives in IndexedDB, which the app clears on sign-out.
 */
export default defineConfig({
  server: { host: "0.0.0.0" },
  preview: { host: "0.0.0.0" },
  plugins: [
    VitePWA({
      // main.tsx registers /sw.js itself, in production builds only.
      injectRegister: false,
      manifest: false,
      registerType: "autoUpdate",
      workbox: {
        globPatterns: ["**/*.{js,css,html}"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/api\//, /^\/health/],
        runtimeCaching: [],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true
      }
      // The plugin is typed against the hoisted Vite used by the test runner,
      // while this app builds with its own Vite 6. The runtime API is the same.
    }) as unknown as PluginOption
  ]
});
