import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],

  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;

          if (
            id.includes("recharts") ||
            id.includes("d3-") ||
            id.includes("victory-vendor")
          ) {
            return "vendor-charts";
          }

          if (id.includes("firebase") || id.includes("@firebase")) {
            return "vendor-firebase";
          }

          if (
            id.includes("react-router") ||
            id.includes("react-dom") ||
            id.includes("/react/") ||
            id.includes("\\react\\")
          ) {
            return "vendor-react";
          }

          return undefined;
        },
      },
    },
  },

  server: {
    proxy: {
      "/api-proxy": {
        target:
          "https://refugio-api-production-1c49e3aa.up.railway.app",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api-proxy/, ""),
      },
    },
  },

  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.tsx"],
    include: ["src/**/*.test.{ts,tsx}"],
    clearMocks: true,
    restoreMocks: true,
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/test/**",
        "src/mocks/**",
        "src/main.tsx",
        "src/**/*.d.ts",
        "src/types/**",
        "src/components/layout/UnderConstructionTemplate.tsx",
      ],
    },
  },
});