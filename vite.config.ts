import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import path from "path";

// Disable Cloudflare Local Explorer by default so dev ports never expose raw D1 SQL unauthenticated.
// Set X_LOCAL_EXPLORER=true explicitly if you want it locally.
process.env.X_LOCAL_EXPLORER ??= "false";

function blockLocalExplorerPlugin(): Plugin {
  return {
    name: "block-local-explorer",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (
          process.env.X_LOCAL_EXPLORER !== "true" &&
          req.url &&
          (req.url.startsWith("/cdn-cgi/local/explorer") ||
            req.url.startsWith("/cdn-cgi/explorer"))
        ) {
          res.statusCode = 404;
          res.end("Not Found");
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [blockLocalExplorerPlugin(), react(), tailwindcss(), cloudflare()],
  server: {
    host: "127.0.0.1",
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@worker": path.resolve(__dirname, "./worker"),
    },
  },
});
