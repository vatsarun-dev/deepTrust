import { defineConfig, loadEnv, type ProxyOptions } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const backendTarget = env.VITE_API_URL || "http://127.0.0.1:5000";
  const backendProxy: ProxyOptions = {
    target: backendTarget,
    changeOrigin: true,
    configure(proxy) {
      proxy.on("error", (_error, _request, response) => {
        if (!response || !("writeHead" in response) || response.headersSent || response.writableEnded) return;
        response.writeHead(502, { "Content-Type": "application/json" }).end(JSON.stringify({
          success: false,
          message: "Vite could not reach the DeepTrust backend. Start it with npm --prefix backend run dev and check its port or VITE_API_URL.",
        }));
      });
    },
  };

  return {
    plugins: [react(), tailwindcss()],
    server: {
      proxy: {
        "/api": backendProxy,
        "/uploads": backendProxy,
      },
    },
  };
});
