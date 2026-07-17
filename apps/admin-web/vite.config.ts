import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { "/v1": { target: process.env.ADMIN_API_PROXY ?? "http://127.0.0.1:3003" } },
  },
  preview: { host: "127.0.0.1", port: 4174 },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.tsx"],
  },
});
