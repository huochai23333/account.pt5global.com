import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

// 用项目随附的编译器打包真实交互组件，避免启动共享 Next 开发服务或加载 .env。
export async function compileSalesLeadScreen(
  output: string,
  entry:
    | "sales-lead-screen.tsx"
    | "mail-lead-links-screen.tsx"
    | "settlement-release-received-screen.tsx"
    | "mail-signature-screen.tsx" = "sales-lead-screen.tsx",
) {
  const root = path.resolve(__dirname, "../../..");
  const local = createRequire(__filename);
  const { webpack } = local("next/dist/compiled/webpack/webpack");
  await local("next/dist/build/swc").loadBindings();
  const from = path.join(root, "app/globals.css");
  const css = await postcss([tailwind({ base: root })]).process(await readFile(from, "utf8"), { from });
  await new Promise<void>((resolve, reject) => {
    webpack(
      {
        mode: "production",
        devtool: false,
        optimization: { minimize: false },
        entry: path.join(__dirname, entry),
        resolve: { alias: { "@": root }, extensions: [".ts", ".tsx", "..."] },
        module: {
          rules: [
            {
              test: /\.tsx?$/,
              exclude: /node_modules/,
              loader: local.resolve("next/dist/build/webpack/loaders/next-swc-loader"),
              options: { isServer: false, rootDir: root, nextConfig: {} },
            },
          ],
        },
        output: { path: output, filename: "lead-screen.js" },
        plugins: [
          new webpack.DefinePlugin({
            "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify("http://localhost"),
            "process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": JSON.stringify("synthetic"),
          }),
        ],
      },
      (error: Error | null, stats: { hasErrors(): boolean; toString(): string }) => {
        if (error) reject(error);
        else if (stats.hasErrors()) reject(new Error(stats.toString()));
        else resolve();
      },
    );
  });
  return { css: css.css, js: await readFile(path.join(output, "lead-screen.js"), "utf8") };
}
