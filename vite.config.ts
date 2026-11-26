// vite.config.js
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

const packageJson = JSON.parse(readFileSync(path.resolve(__dirname, "package.json"), "utf8"));
const gitCommit = process.env.RENDER_GIT_COMMIT || (() => {
  try {
    return execFileSync("git", ["rev-parse", "--short=7", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return "local";
  }
})();
const buildDate = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
}).format(new Date()).toUpperCase();
const appVersion = `v${packageJson.version} • ${buildDate} • ${gitCommit.slice(0, 7)}`;

export default defineConfig({
  define: {
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(appVersion)
  },

  plugins: [
    react({
      babel: {
        plugins: [
          [
            "import",
            { libraryName: "antd", libraryDirectory: "es", style: true }
          ]
        ]
      }
    })
  ],

  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src")
    }
  },

  server: {
    port: 5173,
    open: true,
    proxy: {
      '/api': {
        target: 'https://trailers-backend.onrender.com',
        changeOrigin: true,
        secure: false,
      }
    }
  },

  css: {
    preprocessorOptions: {
      scss: {
        additionalData: `
          @use "@/variables.scss" as *;
          @use "@/theme/styles/variables-light.scss" as *;
        `
      }
    }
  },

  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom", "react-router-dom"],
          "mui-vendor": ["@mui/material", "@mui/icons-material", "@mui/x-data-grid", "@mui/x-date-pickers"],
          "chart-vendor": ["recharts"],
          "antd-vendor": ["antd"],
          "query-vendor": ["@tanstack/react-query"],
          "date-vendor": ["date-fns", "dayjs"]
        }
      }
    },
    chunkSizeWarningLimit: 2000
  },

  // Add base path for deployment
  base: '/'
});
