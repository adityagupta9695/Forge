import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

/** Link previews need a full address, which is only known on the host. */
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL ?? process.env.SITE_HOST;
const shareImage = {
  name: "share-image",
  transformIndexHtml: () => (host ? ["og:image", "twitter:image"].map((k) => ({
    tag: "meta", attrs: { [k.startsWith("og") ? "property" : "name"]: k, content: `https://${host}/og.png` }, injectTo: "head" as const })) : []),
};

/** Lists the built files for src/sw.js. The id changes with any of them, which retires the older copy. */
const offline = {
  name: "offline",
  apply: "build" as const,
  writeBundle({ dir = "dist" }: { dir?: string }) {
    const meta = readFileSync(`${dir}/model/meta.json`, "utf8");
    const files = ["/", "/favicon.svg", "/model/meta.json", `/model/vocab.json?v=${JSON.parse(meta).version}`, ...readdirSync(`${dir}/assets`).map((f) => `/assets/${f}`)];
    const id = createHash("sha256").update(files.join() + meta + readFileSync(`${dir}/index.html`, "utf8")).digest("hex").slice(0, 10);
    writeFileSync(`${dir}/sw.js`, readFileSync("src/sw.js", "utf8").replace("__ID__", id).replace("__FILES__", JSON.stringify(files, null, 1)));
  },
};

export default defineConfig({
  plugins: [shareImage, react(), offline],
  worker: { format: "es" },
  build: { target: "es2022", assetsInlineLimit: 0 },
  optimizeDeps: { exclude: ["onnxruntime-web"] },
});
