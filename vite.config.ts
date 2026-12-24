import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** Link previews need a full address, which is only known on the host. */
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.SITE_HOST;
const shareImage = {
  name: "share-image",
  transformIndexHtml: () => (host ? ["og:image", "twitter:image"].map((k) => ({
    tag: "meta", attrs: { [k.startsWith("og") ? "property" : "name"]: k, content: `https://${host}/og.png` }, injectTo: "head" as const })) : []),
};

export default defineConfig({
  plugins: [shareImage, react()],
  worker: { format: "es" },
  build: { target: "es2022", assetsInlineLimit: 0 },
  optimizeDeps: { exclude: ["onnxruntime-web"] },
});
