import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

import nextWebpack from "next/dist/compiled/webpack/webpack.js";
const { webpack } = nextWebpack;
const here = import.meta.dirname;
const root = resolve(here, "../../..");
export const output = resolve(root, "output/pt5-credit/browser-report");
export const dist = resolve(output, "bundle");

// The production components are compiled as-is. No .env is loaded and the
// client module is replaced at resolution time, before webpack bundles it.
export async function build() {
  await mkdir(dist, { recursive: true });
  const app = resolve(root, "app/globals.css");
  const css = await readFile(app, "utf8");
  const result = await postcss([tailwind({ base: root })]).process(css, {
    from: app,
    to: resolve(dist, "styles.css"),
  });
  await writeFile(resolve(dist, "styles.css"), result.css);
  await new Promise((resolveBuild, reject) => {
    const compiler = webpack({
      context: root,
      mode: "development",
      devtool: false,
      target: "web",
      entry: resolve(here, "entry.tsx"),
      output: { path: dist, filename: "app.js", publicPath: "/" },
      resolve: {
        extensions: [".ts", ".tsx", ".mjs", ".js", ".json"],
        alias: {
          "@/lib/supabase$": resolve(here, "transport.ts"),
          "@": root,
        },
      },
      module: {
        rules: [
          {
            test: /\.tsx?$/,
            exclude: /node_modules/,
            loader: resolve(here, "transpile.mjs"),
          },
        ],
      },
      plugins: [new webpack.optimize.LimitChunkCountPlugin({ maxChunks: 1 })],
      performance: { hints: false },
    });
    compiler.run((error, stats) => {
      compiler.close(() => {});
      if (error) return reject(error);
      if (stats.hasErrors())
        return reject(new Error(stats.toString({ all: false, errors: true })));
      const modules = [...stats.compilation.modules].map(
        (m) => m.resource || "",
      );
      assert(
        modules.includes(resolve(here, "transport.ts")),
        "Missing test-only transport",
      );
      assert(
        !modules.some((m) =>
          /[\\/]lib[\\/]supabase\.ts$|[\\/]@supabase[\\/]/.test(m),
        ),
      );
      resolveBuild();
    });
  });
}
